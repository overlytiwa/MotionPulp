import AVFoundation
import CoreImage
import ExpoModulesCore

struct OpacityPoint: Record {
  @Field var timeMs: Int = 0
  @Field var value: Double = 1
}

struct CompositionVisual {
  var track: CMPersistentTrackID? = nil
  var image: CIImage? = nil
  let start: Double
  let end: Double
  let target: CGRect
  var sourceTransform = CGAffineTransform.identity
  var crop: ClipCrop? = nil
  var visual: VisualSettings? = nil
  var opacity: Double = 1
  var rotation: Double = 0
  var mirrorX: Bool = false
  var mirrorY: Bool = false
  var cover = false
  var opacityPoints: [OpacityPoint] = []

  func opacityAtTime(_ time: Double) -> Double {
    guard let first = opacityPoints.first, let last = opacityPoints.last else { return opacity }
    let position = time * 1000
    if position <= Double(first.timeMs) { return first.value }
    if position >= Double(last.timeMs) { return last.value }
    guard let index = opacityPoints.firstIndex(where: { Double($0.timeMs) >= position }), index > 0 else { return opacity }
    let before = opacityPoints[index - 1], after = opacityPoints[index]
    let t = (position - Double(before.timeMs)) / Double(max(1, after.timeMs - before.timeMs))
    return before.value + (after.value - before.value) * t
  }
}

final class EffectsInstruction: NSObject, AVVideoCompositionInstructionProtocol {
  let timeRange: CMTimeRange
  let enablePostProcessing = false
  let containsTweening = true
  let passthroughTrackID = kCMPersistentTrackID_Invalid
  let requiredSourceTrackIDs: [NSValue]?
  let visuals: [CompositionVisual]
  let background: CIColor

  init(duration: CMTime, visuals: [CompositionVisual], background: CIColor) {
    timeRange = CMTimeRange(start: .zero, duration: duration)
    requiredSourceTrackIDs = Set(visuals.compactMap(\.track)).map { NSNumber(value: $0) }
    self.visuals = visuals
    self.background = background
    super.init()
  }
}

final class EffectsCompositor: NSObject, AVVideoCompositing {
  private let context = CIContext(options: [.cacheIntermediates: false])
  private let queue = DispatchQueue(label: "app.motionpulp.effects-compositor")
  private let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
  let sourcePixelBufferAttributes: [String: Any]? = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
  let requiredPixelBufferAttributesForRenderContext: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]

  func renderContextChanged(_ newRenderContext: AVVideoCompositionRenderContext) {}

  func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
    queue.async {
      let failure = NSError(domain: "MotionPulp", code: 30, userInfo: [NSLocalizedDescriptionKey: "Could not render the video effect."])
      guard let instruction = request.videoCompositionInstruction as? EffectsInstruction,
            let target = request.renderContext.newPixelBuffer() else { request.finish(with: failure); return }
      let rectangle = CGRect(origin: .zero, size: request.renderContext.size)
      let now = request.compositionTime.seconds
      var output = CIImage(color: instruction.background).cropped(to: rectangle)
      for visual in instruction.visuals where now >= visual.start - 0.00001 && now < visual.end {
        var raw = visual.image
        if let track = visual.track, let source = request.sourceFrame(byTrackID: track) {
          raw = ClipVisualEffect.upright(CIImage(cvPixelBuffer: source), transform: visual.sourceTransform)
        }
        guard let raw else { continue }
        guard var image = ClipVisualEffect.apply(raw, settings: visual.visual, time: now) else { request.finish(with: failure); return }
        if let crop = visual.crop {
          let source = image.extent
          image = image.cropped(to: CGRect(x: source.minX + source.width * crop.x, y: source.minY + source.height * (1 - crop.y - crop.height),
                                           width: source.width * crop.width, height: source.height * crop.height))
        }
        let source = image.extent
        let scaleX = visual.target.width / source.width, scaleY = visual.target.height / source.height
        let fit = visual.cover ? max(scaleX, scaleY) : min(scaleX, scaleY)
        let pose = CGAffineTransform(translationX: -source.midX, y: -source.midY)
          .concatenating(CGAffineTransform(scaleX: fit * (visual.mirrorX ? -1 : 1), y: fit * (visual.mirrorY ? -1 : 1)))
          .concatenating(CGAffineTransform(rotationAngle: -visual.rotation * .pi / 180))
          .concatenating(CGAffineTransform(translationX: visual.target.midX, y: visual.target.midY))
        let alpha = visual.opacityAtTime(now)
        if alpha < 1 {
          image = image.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: alpha)])
        }
        output = image.transformed(by: pose).composited(over: output)
      }
      self.context.render(output.cropped(to: rectangle), to: target, bounds: rectangle, colorSpace: self.colorSpace)
      request.finish(withComposedVideoFrame: target)
    }
  }
}
