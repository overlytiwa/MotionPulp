import ExpoModulesCore
import AVFoundation
import UIKit
import ImageIO

struct ClipCrop: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 1
  @Field var height: Double = 1
}
struct ExportClip: Record {
  @Field var uri: String = ""
  @Field var startMs: Int? = nil
  @Field var sourceStartMs: Int = 0
  @Field var sourceDurationMs: Int = 0
  @Field var durationMs: Int = 0
  @Field var speed: Double = 1
  @Field var volume: Double = 1
  @Field var crop: ClipCrop? = nil
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var scale: Double = 1
  @Field var opacity: Double = 1
  @Field var opacityPoints: [OpacityPoint] = []
  @Field var rotation: Double = 0
  @Field var mirrorX: Bool = false
  @Field var mirrorY: Bool = false
  @Field var visual: VisualSettings? = nil
}
struct ExportLayer: Record {
  @Field var kind: String = ""
  @Field var uri: String = ""
  @Field var startMs: Int = 0
  @Field var durationMs: Int = 0
  @Field var sourceStartMs: Int = 0
  @Field var sourceDurationMs: Int = 0
  @Field var speed: Double = 1
  @Field var volume: Double = 1
  @Field var opacity: Double = 1
  @Field var opacityPoints: [OpacityPoint] = []
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var scale: Double = 1
  @Field var rotation: Double = 0
  @Field var mirrorX: Bool = false
  @Field var mirrorY: Bool = false
  @Field var z: Int = 0
  @Field var artwork: TextArtwork? = nil
  @Field var crop: ClipCrop? = nil
  @Field var visual: VisualSettings? = nil
}
struct ExportComposition: Record {
  @Field var clips: [ExportClip] = []
  @Field var layers: [ExportLayer] = []
  @Field var durationMs: Int = 0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var frameRate: Int = 30
  @Field var backgroundColor: String = "#000000"
  @Field var backgroundImageUri: String? = nil
  @Field var backgroundBlur: Double? = nil
}

public class MotionPulpExportModule: Module {
  private func writeFreezeClip(source: URL, time: Double, output: URL) async throws {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: source))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1920, height: 1920)
    generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 120)
    generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 120)
    let image = try generator.copyCGImage(at: CMTime(seconds: time, preferredTimescale: 60_000), actualTime: nil)
    let width = max(2, image.width / 2 * 2), height = max(2, image.height / 2 * 2)
    try await writeStillClip(image: image, width: width, height: height, frames: 90, output: output)
  }

  private func writeStillClip(image: CGImage, width: Int, height: Int, frames: Int64, output: URL) async throws {
    func failure(_ message: String) -> NSError { NSError(domain: "MotionPulp", code: 18, userInfo: [NSLocalizedDescriptionKey: message]) }
    let attributes: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferCGImageCompatibilityKey as String: true, kCVPixelBufferCGBitmapContextCompatibilityKey as String: true]
    var pixels: CVPixelBuffer?
    guard CVPixelBufferCreate(kCFAllocatorDefault, width, height, kCVPixelFormatType_32BGRA, attributes as CFDictionary, &pixels) == kCVReturnSuccess,
          let pixels else { throw failure("Could not allocate the still frame") }
    CVPixelBufferLockBaseAddress(pixels, [])
    let bitmap = CGContext(data: CVPixelBufferGetBaseAddress(pixels), width: width, height: height,
                           bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pixels), space: CGColorSpaceCreateDeviceRGB(),
                           bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    let scale = max(CGFloat(width) / CGFloat(image.width), CGFloat(height) / CGFloat(image.height))
    let size = CGSize(width: CGFloat(image.width) * scale, height: CGFloat(image.height) * scale)
    bitmap?.setFillColor(UIColor.black.cgColor)
    bitmap?.fill(CGRect(x: 0, y: 0, width: width, height: height))
    bitmap?.draw(image, in: CGRect(x: (CGFloat(width) - size.width) / 2, y: (CGFloat(height) - size.height) / 2, width: size.width, height: size.height))
    CVPixelBufferUnlockBaseAddress(pixels, [])
    guard bitmap != nil else { throw failure("Could not render the still frame") }
    let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height])
    let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attributes)
    guard writer.canAdd(input) else { throw failure("Could not configure the video encoder") }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? failure("Could not start the video encoder") }
    writer.startSession(atSourceTime: .zero)
    let queue = DispatchQueue(label: "app.motionpulp.still-writer")
    try await withCheckedThrowingContinuation { (completion: CheckedContinuation<Void, Error>) in
      var frame: Int64 = 0
      var finishing = false
      input.requestMediaDataWhenReady(on: queue) {
        guard !finishing else { return }
        while input.isReadyForMoreMediaData && frame < frames {
          guard adapter.append(pixels, withPresentationTime: CMTime(value: frame, timescale: 30)) else {
            finishing = true
            let error = writer.error ?? failure("Could not encode the still frame")
            writer.cancelWriting()
            completion.resume(throwing: error)
            return
          }
          frame += 1
        }
        if frame == frames {
          finishing = true
          writer.endSession(atSourceTime: CMTime(value: frames, timescale: 30))
          input.markAsFinished()
          writer.finishWriting {
            if writer.status == .completed { completion.resume() }
            else { completion.resume(throwing: writer.error ?? failure("Could not save the still clip")) }
          }
        }
      }
    }
  }
  private func writeCleanAudio(input: URL, output: URL) throws {
    let source = try AVAudioFile(forReading: input, commonFormat: .pcmFormatFloat32, interleaved: false)
    let format = source.processingFormat
    let channels = Int(format.channelCount)
    let destination = try AVAudioFile(forWriting: output, settings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: format.sampleRate,
      AVNumberOfChannelsKey: channels,
    ], commonFormat: .pcmFormatFloat32, interleaved: false)
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8192),
          let samples = buffer.floatChannelData, channels > 0 else {
      throw NSError(domain: "MotionPulp", code: 17, userInfo: [NSLocalizedDescriptionKey: "Could not decode the audio file"])
    }
    let cutoff = Float(exp(-2 * Double.pi * 78 / format.sampleRate))
    let attack = Float(1 - exp(-1 / (0.008 * format.sampleRate)))
    let release = Float(1 - exp(-1 / (0.12 * format.sampleRate)))
    var previous = Array(repeating: Float(0), count: channels)
    var filtered = Array(repeating: Float(0), count: channels)
    var envelope: Float = 0
    var gain: Float = 1
    while source.framePosition < source.length {
      try source.read(into: buffer)
      if buffer.frameLength == 0 { break }
      for frame in 0..<Int(buffer.frameLength) {
        var peak: Float = 0
        for channel in 0..<channels {
          let signal = samples[channel][frame]
          filtered[channel] = cutoff * (filtered[channel] + signal - previous[channel])
          previous[channel] = signal
          peak = max(peak, abs(filtered[channel]))
        }
        envelope += (peak - envelope) * (peak > envelope ? attack : release)
        let knee = min(1, max(0, (envelope - 0.012) / 0.032))
        let target = 0.18 + 0.82 * knee * knee * (3 - 2 * knee)
        gain += (target - gain) * (target > gain ? attack : release)
        for channel in 0..<channels { samples[channel][frame] = filtered[channel] * gain }
      }
      try destination.write(from: buffer)
    }
  }
  private func color(_ value: String) -> UIColor {
    let hex = value.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    guard hex.count == 6 || hex.count == 8, let number = UInt32(hex, radix: 16) else { return .white }
    let rgb = hex.count == 8 ? number >> 8 : number
    let alpha = hex.count == 8 ? CGFloat(number & 255) / 255 : 1
    return UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: alpha)
  }

  private func textImage(_ layer: ExportLayer, output: CGSize) -> CGImage? {
    let size = CGSize(width: max(1, output.width * 0.55), height: max(1, output.height * 0.25))
    return layer.artwork?.image(size: size, scale: output.width / 390)
  }

  private func visibleLayer(_ layer: ExportLayer, output: CGSize, duration: Double) -> CALayer? {
    let bitmap: CGImage?
    if layer.kind == "text" { bitmap = textImage(layer, output: output) }
    else if let url = URL(string: layer.uri), url.isFileURL,
            let source = CGImageSourceCreateWithURL(url as CFURL, nil) {
      bitmap = CGImageSourceCreateImageAtIndex(source, 0, nil)
    } else { bitmap = nil }
    guard let image = bitmap else { return nil }
    let size = CGSize(width: output.width * (layer.kind == "text" ? 0.55 : 0.18) * layer.scale,
                      height: output.height * (layer.kind == "text" ? 0.25 : 0.18) * layer.scale)
    let result = CALayer()
    result.contents = image
    result.contentsGravity = .resizeAspect
    result.frame = CGRect(x: output.width * layer.x - size.width / 2,
                          y: output.height * (1 - layer.y) - size.height / 2,
                          width: size.width, height: size.height)
    result.transform = CATransform3DMakeRotation(CGFloat(layer.rotation) * .pi / 180, 0, 0, 1)
    if layer.mirrorX { result.transform = CATransform3DConcat(result.transform, CATransform3DMakeScale(-1, 1, 1)) }
    if layer.mirrorY { result.transform = CATransform3DConcat(result.transform, CATransform3DMakeScale(1, -1, 1)) }
    let start = Double(layer.startMs) / 1000, end = Double(layer.startMs + layer.durationMs) / 1000
    let epsilon = min(0.001, max(0, (end - start) / 4))
    let samples = [(0.0, 0.0), (max(0, start - epsilon), 0.0), (start, layer.opacity), (max(start, end - epsilon), layer.opacity), (end, 0.0), (duration, 0.0)]
    let animation = CAKeyframeAnimation(keyPath: "opacity")
    animation.keyTimes = samples.map { NSNumber(value: min(1, max(0, $0.0 / duration))) }
    animation.values = samples.map { NSNumber(value: $0.1) }
    animation.calculationMode = .discrete
    animation.duration = duration
    animation.beginTime = AVCoreAnimationBeginTimeAtZero
    animation.isRemovedOnCompletion = false
    animation.fillMode = .both
    result.opacity = 0
    result.add(animation, forKey: "visibility")
    return result
  }

  public func definition() -> ModuleDefinition {
    Name("MotionPulpExport")
    View(TextArtworkView.self) {
      Events("onGlyphBounds")
      Prop("artwork") { (view, value: TextArtwork) in view.artwork = value }
      Prop("canvasScale") { (view, value: Double) in view.canvasScale = value }
      OnViewDidUpdateProps { view in view.synchronize() }
    }
    View(EffectsPreviewView.self) {
      Events("onVideoTime", "onVideoEnd", "onVideoError")
      Prop("uri") { (view, value: String) in view.source = value }
      Prop("still") { (view, value: Bool) in view.still = value }
      Prop("time") { (view, value: Double) in view.seconds = value }
      Prop("seekRevision") { (view, value: Int) in view.seekRevision = value }
      Prop("playing") { (view, value: Bool) in view.playing = value }
      Prop("speed") { (view, value: Double) in view.speed = value }
      Prop("volume") { (view, value: Double) in view.volume = value }
      Prop("visual") { (view, value: VisualSettings?) in view.visual = value }
      OnViewDidUpdateProps { view in view.synchronize() }
    }
    AsyncFunction("reverseVideoAsync") { (source: String, start: Double, seconds: Double, destination: String, promise: Promise) in
      guard let input = URL(string: source), input.isFileURL, let output = URL(string: destination), output.isFileURL,
            !FileManager.default.fileExists(atPath: output.path) else { promise.reject("REVERSE", "Choose a local video and a new destination."); return }
      _ = Task.detached(priority: .userInitiated) {
        do { try await ReverseVideo.render(source: input, start: start, seconds: seconds, output: output); promise.resolve(nil) }
        catch { try? FileManager.default.removeItem(at: output); promise.reject("REVERSE", error.localizedDescription) }
      }
    }
    AsyncFunction("audioPeaksAsync") { (uri: String, start: Double, duration: Double, buckets: Int, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL, start.isFinite, start >= 0,
            duration.isFinite, (0.02...12).contains(duration), (1...160).contains(buckets) else {
        promise.reject("AUDIO", "Invalid audio preview range"); return
      }
      Task {
        do {
          let asset = AVURLAsset(url: url)
          guard let track = try await asset.loadTracks(withMediaType: .audio).first else {
            promise.resolve([Double]()); return
          }
          let reader = try AVAssetReader(asset: asset)
          let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
          ])
          reader.add(output)
          reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 60_000),
                                         duration: CMTime(seconds: duration, preferredTimescale: 60_000))
          guard reader.startReading() else {
            promise.reject("AUDIO", reader.error?.localizedDescription ?? "Could not decode audio"); return
          }
          var peaks = [Double](repeating: 0, count: buckets)
          while let sample = output.copyNextSampleBuffer() {
            guard let block = CMSampleBufferGetDataBuffer(sample),
                  let format = CMSampleBufferGetFormatDescription(sample),
                  let layout = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { continue }
            let channels = Int(layout.mChannelsPerFrame)
            guard channels > 0, layout.mSampleRate > 0 else { continue }
            let timestamp = CMSampleBufferGetPresentationTimeStamp(sample).seconds
            let bytes = CMBlockBufferGetDataLength(block)
            var pcm = [Int16](repeating: 0, count: bytes / MemoryLayout<Int16>.size)
            let status = pcm.withUnsafeMutableBytes { ptr -> OSStatus in
              guard let address = ptr.baseAddress else { return -1 }
              return CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: ptr.count, destination: address)
            }
            guard status == noErr else { continue }
            for (index, value) in pcm.enumerated() {
              let offset = timestamp - start + Double(index / channels) / layout.mSampleRate
              let bucket = Int(offset * Double(buckets) / duration)
              if offset >= 0, peaks.indices.contains(bucket) {
                peaks[bucket] = max(peaks[bucket], Double(abs(Int(value))) / 32768)
              }
            }
          }
          if reader.status == .failed { promise.reject("AUDIO", reader.error?.localizedDescription ?? "Could not decode audio") }
          else { promise.resolve(peaks) }
        } catch { promise.reject("AUDIO", error.localizedDescription) }
      }
    }
    AsyncFunction("mediaDurationAsync") { (uri: String, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL else { promise.reject("MEDIA", "Choose a local audio file"); return }
      Task {
        do {
          let duration = try await AVURLAsset(url: url).load(.duration).seconds
          guard duration.isFinite && duration > 0 else { promise.reject("MEDIA", "The audio file has no duration"); return }
          promise.resolve(duration)
        } catch { promise.reject("MEDIA", error.localizedDescription) }
      }
    }
    AsyncFunction("extractAudioAsync") { (source: String, destination: String, promise: Promise) in
      guard let input = URL(string: source), input.isFileURL,
            let output = URL(string: destination), output.isFileURL,
            !FileManager.default.fileExists(atPath: output.path) else {
        promise.reject("AUDIO", "Choose readable local media and a new audio file"); return
      }
      Task {
        do {
          let asset = AVURLAsset(url: input)
          guard !(try await asset.loadTracks(withMediaType: .audio)).isEmpty else {
            promise.reject("AUDIO", "This clip has no audio track"); return
          }
          guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
            promise.reject("AUDIO", "Could not create the audio exporter"); return
          }
          session.outputURL = output
          session.outputFileType = .m4a
          session.exportAsynchronously {
            if session.status == .completed { promise.resolve(nil) }
            else {
              try? FileManager.default.removeItem(at: output)
              promise.reject("AUDIO", session.error?.localizedDescription ?? "Could not extract audio")
            }
          }
        } catch {
          try? FileManager.default.removeItem(at: output)
          promise.reject("AUDIO", error.localizedDescription)
        }
      }
    }
    AsyncFunction("cleanAudioAsync") { (source: String, destination: String, promise: Promise) in
      guard let input = URL(string: source), input.isFileURL,
            let output = URL(string: destination), output.isFileURL,
            !FileManager.default.fileExists(atPath: output.path) else {
        promise.reject("AUDIO", "Choose readable local media and a new audio file"); return
      }
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          try self.writeCleanAudio(input: input, output: output)
          promise.resolve(nil)
        } catch {
          try? FileManager.default.removeItem(at: output)
          promise.reject("AUDIO", error.localizedDescription)
        }
      }
    }
    AsyncFunction("writeFreezeClipAsync") { (source: String, time: Double, destination: String, promise: Promise) in
      guard let input = URL(string: source), input.isFileURL, time.isFinite, time >= 0,
            let output = URL(string: destination), output.isFileURL,
            !FileManager.default.fileExists(atPath: output.path) else {
        promise.reject("FREEZE", "Choose a frame from a local video"); return
      }
      _ = Task.detached(priority: .userInitiated) {
        do { try await self.writeFreezeClip(source: input, time: time, output: output); promise.resolve(nil) }
        catch { try? FileManager.default.removeItem(at: output); promise.reject("FREEZE", error.localizedDescription) }
      }
    }
    AsyncFunction("videoDisplaySizeAsync") { (uri: String, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL else {
        promise.reject("VIDEO", "Choose a local video"); return
      }
      Task {
        do {
          let tracks = try await AVURLAsset(url: url).loadTracks(withMediaType: .video)
          guard let track = tracks.first else {
            promise.reject("VIDEO", "Video dimensions are unavailable"); return
          }
          let (size, transform) = try await track.load(.naturalSize, .preferredTransform)
          let display = CGRect(origin: .zero, size: size).applying(transform).standardized
          guard display.width > 0, display.height > 0 else {
            promise.reject("VIDEO", "Video dimensions are unavailable"); return
          }
          promise.resolve(["width": Int(display.width.rounded()), "height": Int(display.height.rounded())])
        } catch { promise.reject("VIDEO", error.localizedDescription) }
      }
    }
    AsyncFunction("exportVideoAsync") { (clips: [ExportClip], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard !clips.isEmpty else { promise.reject("EMPTY", "No clips to export"); return }
        let timeline = AVMutableComposition()
        guard let video = timeline.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
              let audio = timeline.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
        else { promise.reject("TRACKS", "Could not make output tracks"); return }
        var insertion = CMTime.zero
        let mix = AVMutableAudioMix()
        let audioParameters = AVMutableAudioMixInputParameters(track: audio)
        do {
          for clip in clips {
            guard let url = URL(string: clip.uri), url.isFileURL, clip.sourceStartMs >= 0, clip.durationMs > 0 else {
              promise.reject("SOURCE", "Invalid local clip source or trim"); return
            }
            let asset = AVURLAsset(url: url)
            guard let sourceVideo = asset.tracks(withMediaType: .video).first else {
              promise.reject("VIDEO", "Source has no video track"); return
            }
            let start = CMTime(value: CMTimeValue(clip.sourceStartMs), timescale: 1000)
            guard clip.sourceDurationMs > 0, clip.volume >= 0, clip.volume <= 1 else { promise.reject("CLIP", "Invalid clip speed or volume"); return }
            let length = CMTime(value: CMTimeValue(clip.sourceDurationMs), timescale: 1000)
            let outputLength = CMTime(value: CMTimeValue(clip.durationMs), timescale: 1000)
            let range = CMTimeRange(start: start, duration: length)
            video.preferredTransform = sourceVideo.preferredTransform
            try video.insertTimeRange(range, of: sourceVideo, at: insertion)
            video.scaleTimeRange(CMTimeRange(start: insertion, duration: length), toDuration: outputLength)
            if let sourceAudio = asset.tracks(withMediaType: .audio).first {
              try audio.insertTimeRange(range, of: sourceAudio, at: insertion)
              audio.scaleTimeRange(CMTimeRange(start: insertion, duration: length), toDuration: outputLength)
              audioParameters.setVolume(Float(clip.volume), at: insertion)
            }
            insertion = CMTimeAdd(insertion, outputLength)
          }
          let output = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-\(UUID().uuidString).mp4")
          guard let session = AVAssetExportSession(asset: timeline, presetName: AVAssetExportPresetHighestQuality) else { promise.reject("SESSION", "Could not create video exporter"); return }
          session.outputURL = output
          session.outputFileType = .mp4
          mix.inputParameters = [audioParameters]
          session.audioMix = mix
          session.exportAsynchronously {
            if session.status == .completed { promise.resolve(output.absoluteString) }
            else { promise.reject("EXPORT", session.error?.localizedDescription ?? "Native video export failed") }
          }
        } catch { promise.reject("EXPORT", error.localizedDescription) }
      }
    }
    AsyncFunction("exportCompositionAsync") { (plan: ExportComposition, promise: Promise) in
      _ = Task.detached(priority: .userInitiated) {
        guard !plan.clips.isEmpty || !plan.layers.isEmpty, plan.durationMs > 0, plan.width > 0, plan.height > 0, [30, 60].contains(plan.frameRate) else {
          promise.reject("PLAN", "Invalid layered export plan"); return
        }
        let outputSize = CGSize(width: plan.width, height: plan.height)
        let renderRect = CGRect(origin: .zero, size: outputSize)
        let total = CMTime(value: CMTimeValue(plan.durationMs), timescale: 1000)
        let needsCanvas = plan.clips.isEmpty || plan.clips.reduce(0, { $0 + $1.durationMs }) < plan.durationMs
        let customEffects = needsCanvas || plan.backgroundBlur != nil
          || plan.clips.contains { $0.visual != nil || !$0.opacityPoints.isEmpty || $0.scale != 1 || $0.x != 0.5 || $0.y != 0.5 }
          || plan.layers.contains { $0.kind != "audio" }
        let composition = AVMutableComposition()
        guard let baseVideo = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
              let baseAudio = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
          promise.reject("TRACKS", "Could not create composition tracks"); return
        }
        var audioParams: [AVAudioMixInputParameters] = []
        let baseAudioParams = AVMutableAudioMixInputParameters(track: baseAudio)
        let baseInstruction = AVMutableVideoCompositionLayerInstruction(assetTrack: baseVideo)
        var overlayInstructions: [(Int, AVVideoCompositionLayerInstruction)] = []
        var backplate: AVVideoCompositionLayerInstruction?
        var baseVisuals: [CompositionVisual] = []
        var topVisuals: [(Int, CompositionVisual)] = []
        var temporaryBackdrop: URL?
        var handingOff = false
        defer { if let temporaryBackdrop, !handingOff { try? FileManager.default.removeItem(at: temporaryBackdrop) } }
        var cursor = CMTime.zero
        do {
          if plan.backgroundImageUri != nil || needsCanvas {
            let invalid = NSError(domain: "MotionPulp", code: 19, userInfo: [NSLocalizedDescriptionKey: "The canvas background could not be read."])
            let image: CGImage?
            if let uri = plan.backgroundImageUri {
              let options = [kCGImageSourceCreateThumbnailFromImageAlways as String: true, kCGImageSourceCreateThumbnailWithTransform as String: true,
                             kCGImageSourceThumbnailMaxPixelSize as String: max(plan.width, plan.height)] as CFDictionary
              guard let url = URL(string: uri), url.isFileURL, let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { throw invalid }
              image = CGImageSourceCreateThumbnailAtIndex(source, 0, options)
            } else {
              let rect = CGRect(x: 0, y: 0, width: 2, height: 2)
              image = UIGraphicsImageRenderer(size: rect.size).image { renderer in
                renderer.cgContext.setFillColor(self.color(plan.backgroundColor).cgColor)
                renderer.cgContext.fill(rect)
              }.cgImage
            }
            guard let image, let track = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw invalid }
            let encoded = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-backdrop-\(UUID().uuidString).mp4")
            temporaryBackdrop = encoded
            try await self.writeStillClip(image: image, width: plan.width, height: plan.height, frames: 6, output: encoded)
            let asset = AVURLAsset(url: encoded)
            guard let source = try await asset.loadTracks(withMediaType: .video).first else { throw invalid }
            let range = try await source.load(.timeRange)
            try track.insertTimeRange(range, of: source, at: .zero)
            if range.duration != total { track.scaleTimeRange(CMTimeRange(start: .zero, duration: range.duration), toDuration: total) }
            backplate = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
            if customEffects { baseVisuals.append(CompositionVisual(track: track.trackID, start: 0, end: total.seconds, target: renderRect)) }
          }
          for clip in plan.clips {
            if let start = clip.startMs { cursor = CMTime(value: CMTimeValue(start), timescale: 1000) }
            guard let url = URL(string: clip.uri), url.isFileURL else { throw NSError(domain: "MotionPulp", code: 1, userInfo: [NSLocalizedDescriptionKey: "A main clip is not local"]) }
            let asset = AVURLAsset(url: url)
            guard let sourceVideo = asset.tracks(withMediaType: .video).first else { throw NSError(domain: "MotionPulp", code: 2, userInfo: [NSLocalizedDescriptionKey: "A main clip has no video track"]) }
            let start = CMTime(value: CMTimeValue(clip.sourceStartMs), timescale: 1000)
            let length = CMTime(value: CMTimeValue(clip.sourceDurationMs), timescale: 1000)
            let outputLength = CMTime(value: CMTimeValue(clip.durationMs), timescale: 1000)
            let range = CMTimeRange(start: start, duration: length)
            try baseVideo.insertTimeRange(range, of: sourceVideo, at: cursor)
            baseVideo.scaleTimeRange(CMTimeRange(start: cursor, duration: length), toDuration: outputLength)
            let oriented = CGRect(origin: .zero, size: sourceVideo.naturalSize).applying(sourceVideo.preferredTransform).standardized
            let displayCrop = clip.crop.map { rect in
              CGRect(x: oriented.minX + rect.x * oriented.width, y: oriented.minY + rect.y * oriented.height,
                     width: rect.width * oriented.width, height: rect.height * oriented.height)
            } ?? oriented
            let bufferCrop = displayCrop.applying(sourceVideo.preferredTransform.inverted()).standardized
            baseInstruction.setCropRectangle(bufferCrop, at: cursor)
            let scale = min(outputSize.width / displayCrop.width, outputSize.height / displayCrop.height)
            let dx = (outputSize.width - displayCrop.width * scale) / 2
            let dy = (outputSize.height - displayCrop.height * scale) / 2
            let transform = sourceVideo.preferredTransform
              .concatenating(CGAffineTransform(translationX: -displayCrop.minX, y: -displayCrop.minY))
              .concatenating(CGAffineTransform(scaleX: scale, y: scale))
              .concatenating(CGAffineTransform(translationX: dx - outputSize.width / 2, y: dy - outputSize.height / 2))
              .concatenating(CGAffineTransform(scaleX: clip.mirrorX ? -1 : 1, y: clip.mirrorY ? -1 : 1))
              .concatenating(CGAffineTransform(rotationAngle: CGFloat(clip.rotation) * .pi / 180))
              .concatenating(CGAffineTransform(translationX: outputSize.width / 2, y: outputSize.height / 2))
            baseInstruction.setTransform(transform, at: cursor)
            baseInstruction.setOpacity(Float(clip.opacity), at: cursor)
            if customEffects {
              if let blur = plan.backgroundBlur {
                var backgroundVisual = VisualSettings()
                backgroundVisual.blur = blur
                baseVisuals.append(CompositionVisual(track: baseVideo.trackID, start: cursor.seconds, end: CMTimeAdd(cursor, outputLength).seconds,
                  target: renderRect, sourceTransform: sourceVideo.preferredTransform, visual: backgroundVisual, cover: true))
              }
              let sized = CGSize(width: outputSize.width * clip.scale, height: outputSize.height * clip.scale)
              let target = CGRect(x: outputSize.width * clip.x - sized.width / 2, y: outputSize.height * (1 - clip.y) - sized.height / 2,
                                  width: sized.width, height: sized.height)
              baseVisuals.append(CompositionVisual(track: baseVideo.trackID, start: cursor.seconds, end: CMTimeAdd(cursor, outputLength).seconds,
                target: target, sourceTransform: sourceVideo.preferredTransform, crop: clip.crop, visual: clip.visual,
                opacity: clip.opacity, rotation: clip.rotation, mirrorX: clip.mirrorX, mirrorY: clip.mirrorY, opacityPoints: clip.opacityPoints))
            }
            if let sourceAudio = asset.tracks(withMediaType: .audio).first {
              try baseAudio.insertTimeRange(range, of: sourceAudio, at: cursor)
              baseAudio.scaleTimeRange(CMTimeRange(start: cursor, duration: length), toDuration: outputLength)
              baseAudioParams.setVolume(Float(clip.volume), at: cursor)
            }
            cursor = CMTimeAdd(cursor, outputLength)
          }
          audioParams.append(baseAudioParams)
          for layer in plan.layers {
            guard layer.startMs >= 0, layer.durationMs > 0, layer.startMs + layer.durationMs <= plan.durationMs + 20 else {
              throw NSError(domain: "MotionPulp", code: 3, userInfo: [NSLocalizedDescriptionKey: "A layer extends outside the main video"])
            }
            let isText = layer.kind == "text"
            let layerWidth = outputSize.width * (isText ? 0.55 : 0.18) * layer.scale
            let layerHeight = outputSize.height * (isText ? 0.25 : 0.18) * layer.scale
            let layerRect = CGRect(x: outputSize.width * layer.x - layerWidth / 2, y: outputSize.height * (1 - layer.y) - layerHeight / 2,
                                   width: layerWidth, height: layerHeight)
            let from = Double(layer.startMs) / 1000, until = Double(layer.startMs + layer.durationMs) / 1000
            if customEffects && (isText || layer.kind == "image") {
              let image: CIImage?
              if isText { image = self.textImage(layer, output: outputSize).map { CIImage(cgImage: $0) } }
              else if let url = URL(string: layer.uri), url.isFileURL { image = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) }
              else { image = nil }
              guard let image else { throw NSError(domain: "MotionPulp", code: 7, userInfo: [NSLocalizedDescriptionKey: "Could not read the visual layer."]) }
              topVisuals.append((layer.z, CompositionVisual(image: image, start: from, end: until, target: layerRect, crop: layer.crop, visual: layer.visual,
                opacity: layer.opacity, rotation: layer.rotation, mirrorX: layer.mirrorX, mirrorY: layer.mirrorY, opacityPoints: layer.opacityPoints)))
            }
            guard layer.kind == "video" || layer.kind == "audio" else { continue }
            guard let url = URL(string: layer.uri), url.isFileURL else { throw NSError(domain: "MotionPulp", code: 4, userInfo: [NSLocalizedDescriptionKey: "A layer source is not local"]) }
            let asset = AVURLAsset(url: url)
            let start = CMTime(value: CMTimeValue(layer.startMs), timescale: 1000)
            let sourceStart = CMTime(value: CMTimeValue(layer.sourceStartMs), timescale: 1000)
            let sourceLength = CMTime(value: CMTimeValue(layer.sourceDurationMs), timescale: 1000)
            let outputLength = CMTime(value: CMTimeValue(layer.durationMs), timescale: 1000)
            let range = CMTimeRange(start: sourceStart, duration: sourceLength)
            if layer.kind == "video" {
              guard let source = asset.tracks(withMediaType: .video).first,
                    let track = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
                throw NSError(domain: "MotionPulp", code: 5, userInfo: [NSLocalizedDescriptionKey: "Overlay has no video track"])
              }
              try track.insertTimeRange(range, of: source, at: start)
              track.scaleTimeRange(CMTimeRange(start: start, duration: sourceLength), toDuration: outputLength)
              let instruction = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
              let oriented = CGRect(origin: .zero, size: source.naturalSize).applying(source.preferredTransform).standardized
              let target = CGSize(width: outputSize.width * 0.18 * layer.scale, height: outputSize.height * 0.18 * layer.scale)
              let fit = min(target.width / oriented.width, target.height / oriented.height)
              let center = CGPoint(x: outputSize.width * layer.x, y: outputSize.height * layer.y)
              let transform = source.preferredTransform
                .concatenating(CGAffineTransform(translationX: -oriented.midX, y: -oriented.midY))
                .concatenating(CGAffineTransform(scaleX: fit * (layer.mirrorX ? -1 : 1), y: fit * (layer.mirrorY ? -1 : 1)))
                .concatenating(CGAffineTransform(rotationAngle: CGFloat(layer.rotation) * .pi / 180))
                .concatenating(CGAffineTransform(translationX: center.x, y: center.y))
              instruction.setTransform(transform, at: start)
              instruction.setOpacity(Float(layer.opacity), at: start)
              instruction.setOpacity(0, at: CMTimeAdd(start, outputLength))
              overlayInstructions.append((layer.z, instruction))
              if customEffects {
                topVisuals.append((layer.z, CompositionVisual(track: track.trackID, start: from, end: until, target: layerRect,
                  sourceTransform: source.preferredTransform, crop: layer.crop, visual: layer.visual, opacity: layer.opacity, rotation: layer.rotation,
                  mirrorX: layer.mirrorX, mirrorY: layer.mirrorY, opacityPoints: layer.opacityPoints)))
              }
            }
            if let sourceAudio = asset.tracks(withMediaType: .audio).first,
               let audioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
              try audioTrack.insertTimeRange(range, of: sourceAudio, at: start)
              audioTrack.scaleTimeRange(CMTimeRange(start: start, duration: sourceLength), toDuration: outputLength)
              let params = AVMutableAudioMixInputParameters(track: audioTrack)
              params.setVolume(Float(layer.volume), at: start)
              audioParams.append(params)
            } else if layer.kind == "audio" { throw NSError(domain: "MotionPulp", code: 6, userInfo: [NSLocalizedDescriptionKey: "Audio layer has no audio track"]) }
          }
          let instruction = AVMutableVideoCompositionInstruction()
          instruction.timeRange = CMTimeRange(start: .zero, duration: total)
          instruction.backgroundColor = self.color(plan.backgroundColor).cgColor
          instruction.layerInstructions = overlayInstructions.sorted { $0.0 > $1.0 }.map { $0.1 } + [baseInstruction] + [backplate].compactMap { $0 }
          let videoComposition = AVMutableVideoComposition()
          videoComposition.renderSize = outputSize
          videoComposition.frameDuration = CMTime(value: 1, timescale: CMTimeScale(plan.frameRate))
          if customEffects {
            videoComposition.customVideoCompositorClass = EffectsCompositor.self
            videoComposition.instructions = [EffectsInstruction(duration: total, visuals: baseVisuals + topVisuals.sorted { $0.0 < $1.0 }.map { $0.1 },
                                                               background: CIColor(color: self.color(plan.backgroundColor)))]
          } else {
            videoComposition.instructions = [instruction]
          }
          let imageLayers = plan.layers.filter { $0.kind == "text" || $0.kind == "image" }.sorted { $0.z < $1.z }
          if !customEffects && !imageLayers.isEmpty {
            let parent = CALayer(), videoLayer = CALayer()
            parent.frame = CGRect(origin: .zero, size: outputSize)
            videoLayer.frame = parent.frame
            parent.addSublayer(videoLayer)
            for layer in imageLayers {
              guard let visual = self.visibleLayer(layer, output: outputSize, duration: Double(plan.durationMs) / 1000) else {
                throw NSError(domain: "MotionPulp", code: 7, userInfo: [NSLocalizedDescriptionKey: "Could not render image or text layer"])
              }
              parent.addSublayer(visual)
            }
            videoComposition.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parent)
          }
          let mix = AVMutableAudioMix()
          mix.inputParameters = audioParams
          let output = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-\(UUID().uuidString).mp4")
          guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else { promise.reject("SESSION", "Could not create layered exporter"); return }
          session.outputURL = output
          session.outputFileType = .mp4
          session.videoComposition = videoComposition
          session.audioMix = mix
          session.audioTimePitchAlgorithm = .spectral
          let backdropToRemove = temporaryBackdrop
          handingOff = true
          session.exportAsynchronously {
            if let backdropToRemove { try? FileManager.default.removeItem(at: backdropToRemove) }
            if session.status == .completed { promise.resolve(output.absoluteString) }
            else { try? FileManager.default.removeItem(at: output); promise.reject("EXPORT", session.error?.localizedDescription ?? "Layered video export failed") }
          }
        } catch { promise.reject("EXPORT", error.localizedDescription) }
      }
    }
    AsyncFunction("sampleVideoFramesAsync") { (uri: String, times: [Double], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), url.isFileURL, !times.isEmpty, times.count <= 6,
              times.allSatisfy({ $0.isFinite && $0 >= 0 }) else {
          promise.reject("FRAMES", "Choose up to six valid timestamps from a local video"); return
        }
        let asset = AVURLAsset(url: url)
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 384, height: 384)
        var outputs: [String] = []
        do {
          for time in times {
            let frame = try generator.copyCGImage(at: CMTime(seconds: time, preferredTimescale: 600), actualTime: nil)
            guard let jpeg = UIImage(cgImage: frame).jpegData(compressionQuality: 0.78) else { throw NSError(domain: "MotionPulp", code: 1) }
            let output = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-frame-\(UUID().uuidString).jpg")
            try jpeg.write(to: output, options: .atomic)
            outputs.append(output.absoluteString)
          }
          promise.resolve(outputs)
        } catch {
          outputs.forEach { try? FileManager.default.removeItem(at: URL(string: $0)!) }
          promise.reject("FRAMES", error.localizedDescription)
        }
      }
    }
    AsyncFunction("sampleImageAsync") { (uri: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), url.isFileURL,
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
          promise.reject("IMAGE", "Choose a readable local image"); return
        }
        let options: [CFString: Any] = [
          kCGImageSourceCreateThumbnailFromImageAlways: true,
          kCGImageSourceCreateThumbnailWithTransform: true,
          kCGImageSourceThumbnailMaxPixelSize: 384,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.82) else {
          promise.reject("IMAGE", "Could not decode image sample"); return
        }
        do {
          let output = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-image-\(UUID().uuidString).jpg")
          try jpeg.write(to: output, options: .atomic)
          promise.resolve(output.absoluteString)
        } catch { promise.reject("IMAGE", error.localizedDescription) }
      }
    }
  }
}
