import AVFoundation
import CoreImage
import ExpoModulesCore
import MetalKit

final class EffectsPreviewView: ExpoView {
  var source = ""
  var still = false
  var seconds = 0.0
  var seekRevision = 0
  var playing = false
  var speed = 1.0
  var volume = 1.0
  var visual: VisualSettings?
  let onVideoTime = EventDispatcher()
  let onVideoEnd = EventDispatcher()
  let onVideoError = EventDispatcher()

  private let player = AVPlayer()
  private let renderView: MTKView
  private let context: CIContext?
  private let commands: MTLCommandQueue?
  private var link: CADisplayLink?
  private var output: AVPlayerItemVideoOutput?
  private var endObserver: NSObjectProtocol?
  private var statusObserver: NSKeyValueObservation?
  private var sourceTask: Task<Void, Never>?
  private var rawImage: CIImage?
  private var transform = CGAffineTransform.identity
  private var loaded = ""
  private var loadedStill = false
  private var lastSeek = -1
  private var lastTick = -1.0
  private var dirty = true
  private var renderError = false

  required init(appContext: AppContext? = nil) {
    let device = MTLCreateSystemDefaultDevice()
    renderView = MTKView(frame: .zero, device: device)
    context = device.map { CIContext(mtlDevice: $0, options: [.cacheIntermediates: false]) }
    commands = device?.makeCommandQueue()
    super.init(appContext: appContext)
    backgroundColor = .clear
    isOpaque = false
    isUserInteractionEnabled = false
    renderView.framebufferOnly = false
    renderView.isOpaque = false
    renderView.isPaused = true
    renderView.backgroundColor = .clear
    renderView.clearColor = MTLClearColorMake(0, 0, 0, 0)
    addSubview(renderView)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    renderView.frame = bounds
    dirty = true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    link?.invalidate()
    link = nil
    if window != nil {
      dirty = true
      let target = DisplayTarget(owner: self)
      let displayLink = CADisplayLink(target: target, selector: #selector(DisplayTarget.tick))
      displayLink.preferredFrameRateRange = CAFrameRateRange(minimum: 20, maximum: 60, preferred: 30)
      displayLink.add(to: .main, forMode: .common)
      link = displayLink
      synchronize()
    } else { player.pause() }
  }

  deinit {
    link?.invalidate()
    sourceTask?.cancel()
    statusObserver?.invalidate()
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
  }

  func synchronize() {
    dirty = true
    if loaded != source || loadedStill != still {
      loaded = source
      loadedStill = still
      loadSource()
    }
    guard !still, player.currentItem?.status == .readyToPlay else { return }
    if lastSeek != seekRevision {
      lastSeek = seekRevision
      let position = CMTime(seconds: max(0, seconds), preferredTimescale: 6000)
      player.seek(to: position, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in self?.dirty = true }
    }
    player.volume = Float(min(1, max(0, volume)))
    if playing && window != nil {
      let rate = Float(min(4, max(0.25, speed)))
      if player.rate != rate {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback, options: .mixWithOthers)
        player.playImmediately(atRate: rate)
      }
    } else { player.pause() }
  }

  private func loadSource() {
    sourceTask?.cancel()
    statusObserver?.invalidate()
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = nil
    player.pause()
    player.replaceCurrentItem(with: nil)
    output = nil
    rawImage = nil
    renderError = false
    lastSeek = -1
    lastTick = -1
    guard let url = URL(string: source), url.isFileURL else { return }
    if still {
      rawImage = CIImage(contentsOf: url, options: [.applyOrientationProperty: true])
      if rawImage == nil { onVideoError(["message": "Could not read the preview image."]) }
      return
    }
    sourceTask = Task { @MainActor [weak self] in
      do {
        let asset = AVURLAsset(url: url)
        guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw CocoaError(.fileReadCorruptFile) }
        let rotation = try await track.load(.preferredTransform)
        guard let self, !Task.isCancelled else { return }
        self.transform = rotation
        let capture = AVPlayerItemVideoOutput(pixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        let item = AVPlayerItem(asset: asset)
        item.audioTimePitchAlgorithm = .timeDomain
        item.add(capture)
        self.output = capture
        self.statusObserver = item.observe(\.status) { [weak self] item, _ in
          DispatchQueue.main.async { [weak self] in
            if item.status == .readyToPlay { self?.synchronize() }
            if item.status == .failed { self?.onVideoError(["message": item.error?.localizedDescription ?? "Could not preview this video."]) }
          }
        }
        self.endObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
          if self?.playing == true { self?.onVideoEnd() }
        }
        self.player.replaceCurrentItem(with: item)
      } catch {
        if !Task.isCancelled { self?.onVideoError(["message": error.localizedDescription]) }
      }
    }
  }

  fileprivate func draw() {
    if let output {
      let requested = output.itemTime(forHostTime: CACurrentMediaTime())
      if output.hasNewPixelBuffer(forItemTime: requested), let pixel = output.copyPixelBuffer(forItemTime: requested, itemTimeForDisplay: nil) {
        rawImage = ClipVisualEffect.upright(CIImage(cvPixelBuffer: pixel), transform: transform)
        dirty = true
      }
      let time = player.currentTime().seconds
      if playing, time.isFinite, abs(time - lastTick) >= 0.08 {
        lastTick = time
        onVideoTime(["seconds": time])
      }
    }
    guard dirty, let rawImage, let context, let commands, let buffer = commands.makeCommandBuffer(), let drawable = renderView.currentDrawable else { return }
    guard let image = ClipVisualEffect.apply(rawImage, settings: visual, time: player.currentTime().seconds) else {
      if !renderError { onVideoError(["message": "The selected effect could not be drawn."]); renderError = true }
      dirty = false
      return
    }
    let width = CGFloat(drawable.texture.width), height = CGFloat(drawable.texture.height)
    let scale = min(width / image.extent.width, height / image.extent.height)
    let drawing = image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY)
      .concatenating(CGAffineTransform(scaleX: scale, y: scale))
      .concatenating(CGAffineTransform(translationX: (width - image.extent.width * scale) / 2, y: (height - image.extent.height * scale) / 2)))
    let rectangle = CGRect(x: 0, y: 0, width: width, height: height)
    let composed = drawing.composited(over: CIImage(color: .clear).cropped(to: rectangle))
    context.render(composed, to: drawable.texture, commandBuffer: buffer, bounds: rectangle, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
    buffer.present(drawable)
    buffer.commit()
    dirty = false
  }
}

private final class DisplayTarget: NSObject {
  weak var owner: EffectsPreviewView?
  init(owner: EffectsPreviewView) { self.owner = owner }
  @objc func tick() { owner?.draw() }
}
