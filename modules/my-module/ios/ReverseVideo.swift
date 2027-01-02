import AVFoundation
import CoreGraphics
import Foundation

enum ReverseVideo {
  private static func failure(_ detail: String) -> NSError {
    NSError(domain: "MotionPulp", code: 40, userInfo: [NSLocalizedDescriptionKey: detail])
  }

  static func render(source: URL, start: Double, seconds: Double, output: URL) async throws {
    let asset = AVURLAsset(url: source)
    let assetDuration = try await asset.load(.duration)
    guard assetDuration.seconds.isFinite, start.isFinite, seconds.isFinite, start >= 0, seconds >= 0.2,
          start + seconds <= assetDuration.seconds + 0.02, !(try await asset.loadTracks(withMediaType: .video)).isEmpty else {
      throw failure("Choose a readable video to reverse.")
    }
    let duration = CMTime(seconds: min(seconds, assetDuration.seconds - start), preferredTimescale: 60000)
    guard let soundtrack = try await asset.loadTracks(withMediaType: .audio).first else { try await encode(asset, start: start, duration: duration, to: output); return }
    let video = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-reverse-\(UUID()).mp4")
    let audio = FileManager.default.temporaryDirectory.appendingPathComponent("motionpulp-reverse-\(UUID()).wav")
    defer {
      try? FileManager.default.removeItem(at: video)
      try? FileManager.default.removeItem(at: audio)
    }
    try await encode(asset, start: start, duration: duration, to: video)
    let successfullyRead = try reverseAudio(asset: asset, track: soundtrack, start: start, duration: duration, output: audio)
    if successfullyRead { try await combine(video: video, audio: audio, output: output) }
    else { try FileManager.default.moveItem(at: video, to: output) }
  }

  private static func encode(_ asset: AVAsset, start: Double, duration: CMTime, to output: URL) async throws {
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 1920, height: 1920)
    generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 30)
    generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 30)
    let first = try generator.copyCGImage(at: CMTime(seconds: start + max(0, duration.seconds - 1.0 / 60), preferredTimescale: 60000), actualTime: nil)
    let width = max(2, first.width / 2 * 2), height = max(2, first.height / 2 * 2)
    let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height])
    let pixelAttributes: [String: Any] = [kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
      kCVPixelBufferCGImageCompatibilityKey as String: true]
    let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: pixelAttributes)
    guard writer.canAdd(input) else { throw failure("Could not configure the reverse video encoder.") }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? failure("Could not create the reversed video file.") }
    writer.startSession(atSourceTime: .zero)
    let frames = Int64(ceil(duration.seconds * 30))
    let queue = DispatchQueue(label: "app.motionpulp.reverse-video")
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      var frame: Int64 = 0
      var finishing = false
      input.requestMediaDataWhenReady(on: queue) {
        guard !finishing else { return }
        do {
          while input.isReadyForMoreMediaData && frame < frames {
            try autoreleasepool {
              let time = start + max(0, duration.seconds - (Double(frame) + 0.5) / 30)
              let image = frame == 0 ? first : try generator.copyCGImage(at: CMTime(seconds: time, preferredTimescale: 60000), actualTime: nil)
              guard let pool = adapter.pixelBufferPool else { throw failure("Could not allocate reverse frames.") }
              var buffer: CVPixelBuffer?
              guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let buffer else { throw failure("Could not allocate a reverse frame.") }
              CVPixelBufferLockBaseAddress(buffer, [])
              let bitmap = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height, bitsPerComponent: 8,
                                     bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
                                     bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
              bitmap?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
              CVPixelBufferUnlockBaseAddress(buffer, [])
              guard bitmap != nil, adapter.append(buffer, withPresentationTime: CMTime(value: frame, timescale: 30)) else {
                throw writer.error ?? failure("Could not encode a reverse frame.")
              }
              frame += 1
            }
          }
          if frame == frames {
            finishing = true
            writer.endSession(atSourceTime: duration)
            input.markAsFinished()
            writer.finishWriting {
              if writer.status == .completed { continuation.resume() }
              else { continuation.resume(throwing: writer.error ?? failure("The reversed video could not be written.")) }
            }
          }
        } catch {
          finishing = true
          writer.cancelWriting()
          continuation.resume(throwing: error)
        }
      }
    }
  }

  private static func reverseAudio(asset: AVAsset, track: AVAssetTrack, start: Double, duration: CMTime, output: URL) throws -> Bool {
    let reader = try AVAssetReader(asset: asset)
    let audio = AVAssetReaderTrackOutput(track: track, outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ])
    audio.alwaysCopiesSampleData = false
    reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 60000), duration: duration)
    guard reader.canAdd(audio) else { throw failure("Could not configure the reverse audio decoder.") }
    reader.add(audio)
    guard reader.startReading() else { throw reader.error ?? failure("Could not decode the clip’s audio.") }
    guard FileManager.default.createFile(atPath: output.path, contents: nil) else { throw failure("Could not create the reversed audio file.") }
    let file = try FileHandle(forWritingTo: output)
    defer { try? file.close() }
    var wrote = false
    while let sample = audio.copyNextSampleBuffer() {
      guard let description = CMSampleBufferGetFormatDescription(sample),
            let format = CMAudioFormatDescriptionGetStreamBasicDescription(description)?.pointee,
            let block = CMSampleBufferGetDataBuffer(sample) else { continue }
      let channels = Int(format.mChannelsPerFrame)
      let rate = format.mSampleRate
      let stride = channels * 2
      guard channels > 0 && rate > 0 && Int(format.mBytesPerFrame) == stride else { throw failure("The clip has an unsupported audio sample format.") }
      let frames = Int((duration.seconds * rate).rounded(.down))
      if !wrote {
        try writeWaveHeader(file, rate: Int(rate), channels: channels, frames: frames)
        wrote = true
      }
      let sampleTime = CMSampleBufferGetPresentationTimeStamp(sample).seconds
      guard sampleTime.isFinite else { continue }
      let startFrame = Int(((sampleTime - start) * rate).rounded())
      let length = CMBlockBufferGetDataLength(block)
      let available = min(CMSampleBufferGetNumSamples(sample), length / stride)
      let from = min(available, max(0, -startFrame))
      let count = min(available - from, max(0, frames - startFrame - from))
      if count == 0 { continue }
      var shuffled = Data(count: count * stride)
      try shuffled.withUnsafeMutableBytes { pointer in
        guard let outputBytes = pointer.baseAddress else { throw failure("Could not allocate reverse audio.") }
        var sourceBytes = Data(count: count * stride)
        try sourceBytes.withUnsafeMutableBytes { rawSource in
          guard let bytes = rawSource.baseAddress,
                CMBlockBufferCopyDataBytes(block, atOffset: from * stride, dataLength: count * stride, destination: bytes) == kCMBlockBufferNoErr else {
            throw failure("Could not read a decoded audio segment.")
          }
          for i in 0..<count {
            outputBytes.advanced(by: i * stride).copyMemory(from: bytes.advanced(by: (count - 1 - i) * stride), byteCount: stride)
          }
        }
      }
      try file.seek(toOffset: UInt64(44 + (frames - startFrame - from - count) * stride))
      try file.write(contentsOf: shuffled)
    }
    guard reader.status == .completed else { throw reader.error ?? failure("Could not read the selected audio range.") }
    return wrote
  }

  private static func writeWaveHeader(_ file: FileHandle, rate: Int, channels: Int, frames: Int) throws {
    let size = frames * channels * 2
    guard size > 0 && size < Int(Int32.max) - 44 else { throw failure("The selected audio is too long to reverse.") }
    var header = Data("RIFF".utf8)
    func append<T: FixedWidthInteger>(_ value: T) { Swift.withUnsafeBytes(of: value.littleEndian) { header.append(contentsOf: $0) } }
    append(UInt32(size + 36))
    header.append(contentsOf: "WAVEfmt ".utf8)
    append(UInt32(16))
    append(UInt16(1))
    append(UInt16(channels))
    append(UInt32(rate))
    append(UInt32(rate * channels * 2))
    append(UInt16(channels * 2))
    append(UInt16(16))
    header.append(contentsOf: "data".utf8)
    append(UInt32(size))
    try file.truncate(atOffset: UInt64(44 + size))
    try file.write(contentsOf: header)
  }

  private static func combine(video reversedVideo: URL, audio reversedAudio: URL, output: URL) async throws {
    let rendered = AVURLAsset(url: reversedVideo)
    let waveform = AVURLAsset(url: reversedAudio)
    let timeline = AVMutableComposition()
    guard let source = try await rendered.loadTracks(withMediaType: .video).first,
          let soundtrack = try await waveform.loadTracks(withMediaType: .audio).first,
          let video = timeline.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
          let audio = timeline.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw failure("Could not combine the reversed clip and audio.") }
    let range = try await source.load(.timeRange)
    try video.insertTimeRange(range, of: source, at: .zero)
    let audioRange = try await soundtrack.load(.timeRange).intersection(CMTimeRange(start: .zero, duration: range.duration))
    if audioRange.duration.seconds > 0 { try audio.insertTimeRange(audioRange, of: soundtrack, at: .zero) }
    guard let session = AVAssetExportSession(asset: timeline, presetName: AVAssetExportPresetHighestQuality) else {
      throw failure("The clip could not be saved with its reversed audio.")
    }
    session.outputURL = output
    session.outputFileType = .mp4
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        if session.status == .completed { continuation.resume() }
        else { continuation.resume(throwing: session.error ?? failure("Could not save the reversed clip.")) }
      }
    }
  }
}
