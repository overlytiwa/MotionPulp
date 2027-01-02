package app.motionpulp.export

import android.content.Context
import android.graphics.Bitmap
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.opengl.EGL14
import android.opengl.EGLExt
import android.opengl.GLES20
import android.os.Build
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.UnstableApi
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.ceil

@UnstableApi
internal object ReverseVideo {
  private const val fps = 30

  fun render(context: Context, uri: Uri, start: Double, seconds: Double, output: File, soundtrack: File): Boolean {
    val reader = MediaMetadataRetriever()
    val audio = MediaExtractor()
    try {
      reader.setDataSource(context, uri)
      val duration = (reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0) / 1000.0
      require(start >= 0 && seconds >= .2 && start + seconds <= duration + .02) { "Choose a valid range inside the source video." }
      val clipDuration = minOf(seconds, duration - start)
      val sourceWidth = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val sourceHeight = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      require(sourceWidth > 0 && sourceHeight > 0) { "This media does not contain a video track." }
      val rotation = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val scale = minOf(1.0, 1920.0 / maxOf(sourceWidth, sourceHeight))
      val sampleWidth = maxOf(2, (sourceWidth * scale).toInt() / 2 * 2)
      val sampleHeight = maxOf(2, (sourceHeight * scale).toInt() / 2 * 2)
      fun frame(index: Int): Bitmap {
        val at = ((start + maxOf(0.0, clipDuration - (index + .5) / fps)) * 1_000_000).toLong()
        val image = if (Build.VERSION.SDK_INT >= 27) reader.getScaledFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST, sampleWidth, sampleHeight)
        else reader.getFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST)
        return requireNotNull(image) { "Could not decode a frame in the selected range." }
      }
      audio.setDataSource(context, uri, null)
      val audioIndex = (0 until audio.trackCount).firstOrNull { audio.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
      val width = if (rotation % 180 == 0) sampleWidth else sampleHeight
      val height = if (rotation % 180 == 0) sampleHeight else sampleWidth
      encode(output, width, height, ceil(clipDuration * fps).toInt(), ::frame)
      if (audioIndex == null) return false
      reverseAudio(audio, audioIndex, (start * 1_000_000).toLong(), (clipDuration * 1_000_000).toLong(), soundtrack)
      return true
    } finally {
      reader.release()
      audio.release()
    }
  }

  private fun encode(output: File, width: Int, height: Int, frameCount: Int, frame: (Int) -> Bitmap) {
    val mux = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    val encoder = try { MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC) }
      catch (error: Exception) { mux.release(); throw error }
    val info = MediaCodec.BufferInfo()
    var videoTrack = -1
    var muxStarted = false
    var finished = false
    fun drain(wait: Boolean) {
      val deadline = System.nanoTime() + 10_000_000_000L
      while (!finished) {
        when (val slot = encoder.dequeueOutputBuffer(info, if (wait) 10_000 else 0)) {
          MediaCodec.INFO_TRY_AGAIN_LATER -> if (!wait) return else check(System.nanoTime() < deadline) { "The reverse encoder stopped responding." }
          MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            videoTrack = mux.addTrack(encoder.outputFormat)
            mux.start()
            muxStarted = true
          }
          else -> if (slot >= 0) {
            val encoded = encoder.getOutputBuffer(slot)
            if (encoded != null && info.size > 0 && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) mux.writeSampleData(videoTrack, encoded, info)
            finished = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
            encoder.releaseOutputBuffer(slot, false)
          }
        }
      }
    }
    try {
      val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
        setInteger(MediaFormat.KEY_BIT_RATE, (width * height * 5).coerceIn(900_000, 12_000_000))
        setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      }
      encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      val surface = encoder.createInputSurface()
      try {
        encoder.start()
        val display = GlUtil.getDefaultEglDisplay()
        val glContext = GlUtil.createEglContext(display)
        val target = GlUtil.createEglSurface(display, surface, C.COLOR_TRANSFER_SDR, true)
        try {
          GlUtil.focusEglSurface(display, glContext, target, width, height)
          val program = GlProgram(VERTEX, FRAGMENT)
          try {
            for (index in 0 until frameCount) {
              drain(false)
              val nativeFrame = frame(index)
              val image = if (nativeFrame.config == Bitmap.Config.ARGB_8888) nativeFrame else nativeFrame.copy(Bitmap.Config.ARGB_8888, false) ?: nativeFrame
              val texture = GlUtil.createTexture(image)
              try {
                program.use()
                program.setBufferAttribute("aPosition", GlUtil.getNormalizedCoordinateBounds(), 4)
                program.setSamplerTexIdUniform("uSource", texture, 0)
                program.bindAttributesAndUniforms()
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
                GlUtil.checkGlError()
                check(EGLExt.eglPresentationTimeANDROID(display, target, index * 1_000_000_000L / fps)) { "Could not time the reverse frame." }
                check(EGL14.eglSwapBuffers(display, target)) { "Could not submit a reverse frame." }
              } finally {
                GlUtil.deleteTexture(texture)
                if (image !== nativeFrame) image.recycle()
                nativeFrame.recycle()
              }
            }
            encoder.signalEndOfInputStream()
            drain(true)
          } finally { program.delete() }
        } finally {
          GlUtil.destroyEglSurface(display, target)
          GlUtil.destroyEglContext(display, glContext)
        }
      } finally { surface.release() }
    } finally {
      try { encoder.release() } finally { try { if (muxStarted) mux.stop() } finally { mux.release() } }
    }
  }

  private fun reverseAudio(source: MediaExtractor, track: Int, startUs: Long, durationUs: Long, output: File) {
    val format = source.getTrackFormat(track)
    val codec = MediaCodec.createDecoderByType(requireNotNull(format.getString(MediaFormat.KEY_MIME)))
    try {
      source.selectTrack(track)
      source.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      codec.configure(format, null, null, 0)
      codec.start()
      val info = MediaCodec.BufferInfo()
      var audioFormat = format
      var headerReady = false
      var inputEnded = false
      var outputEnded = false
      var progress = SystemClock.elapsedRealtime()
      RandomAccessFile(output, "rw").use { wave ->
        while (!outputEnded) {
          check(SystemClock.elapsedRealtime() - progress < 10_000) { "The reverse audio decoder stopped responding." }
          if (!inputEnded) {
            val slot = codec.dequeueInputBuffer(4_000)
            if (slot >= 0) {
              val timestamp = source.sampleTime
              val buffer = requireNotNull(codec.getInputBuffer(slot))
              val size = if (timestamp >= 0 && timestamp < startUs + durationUs) source.readSampleData(buffer, 0) else -1
              if (size < 0) {
                inputEnded = true
                codec.queueInputBuffer(slot, 0, 0, startUs + durationUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              } else {
                codec.queueInputBuffer(slot, 0, size, timestamp, 0)
                source.advance()
              }
              progress = SystemClock.elapsedRealtime()
            }
          }
          val slot = codec.dequeueOutputBuffer(info, 4_000)
          if (slot == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) audioFormat = codec.outputFormat
          if (slot < 0) continue
          val rate = audioFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          val channels = audioFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          val frameBytes = channels * 2
          val totalFrames = (durationUs * rate / 1_000_000).coerceAtLeast(1)
          if (!headerReady) {
            writeWaveHeader(wave, rate, channels, totalFrames)
            headerReady = true
          }
          val pcm = if (audioFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) audioFormat.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
          require(pcm == AudioFormat.ENCODING_PCM_16BIT || pcm == AudioFormat.ENCODING_PCM_FLOAT) { "The clip has an unsupported audio sample format." }
          val samples = codec.getOutputBuffer(slot)?.order(ByteOrder.nativeOrder())
          if (samples != null && info.size > 0) {
            val bytesPerChannel = if (pcm == AudioFormat.ENCODING_PCM_FLOAT) 4 else 2
            val inputFrameBytes = channels * bytesPerChannel
            val available = info.size / inputFrameBytes
            val startFrame = kotlin.math.round((info.presentationTimeUs - startUs) * rate / 1_000_000.0).toLong()
            val from = (-startFrame).coerceIn(0, available.toLong()).toInt()
            val count = minOf((available - from).toLong(), (totalFrames - startFrame - from).coerceAtLeast(0)).toInt()
            if (count > 0) {
              val buffer = ByteBuffer.allocate(count * frameBytes).order(ByteOrder.LITTLE_ENDIAN)
              for (frame in count - 1 downTo 0) {
                samples.position(info.offset + (from + frame) * inputFrameBytes)
                repeat(channels) {
                  val value = if (pcm == AudioFormat.ENCODING_PCM_FLOAT) (samples.float.coerceIn(-1f, 1f) * 32767).toInt().toShort() else samples.short
                  buffer.putShort(value)
                }
              }
              wave.seek(44 + (totalFrames - startFrame - from - count) * frameBytes)
              wave.write(buffer.array())
            }
          }
          outputEnded = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
          codec.releaseOutputBuffer(slot, false)
          progress = SystemClock.elapsedRealtime()
        }
        check(headerReady) { "Could not decode the clip’s audio." }
      }
    } finally { codec.release() }
  }

  private fun writeWaveHeader(file: RandomAccessFile, rate: Int, channels: Int, frames: Long) {
    val dataBytes = frames * channels * 2
    require(dataBytes in 2..(Int.MAX_VALUE.toLong() - 44)) { "The selected audio is too long to reverse." }
    val bytes = dataBytes.toInt()
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    header.put("RIFF".toByteArray()).putInt(bytes + 36).put("WAVEfmt ".toByteArray()).putInt(16)
      .putShort(1).putShort(channels.toShort()).putInt(rate).putInt(rate * channels * 2)
      .putShort((channels * 2).toShort()).putShort(16).put("data".toByteArray()).putInt(bytes)
    file.setLength(44L + bytes)
    file.write(header.array())
  }

  private const val VERTEX = """
    attribute vec4 aPosition;
    varying vec2 vUV;
    void main() {
      gl_Position = aPosition;
      vUV = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
    }
  """
  private const val FRAGMENT = """
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uSource;
    void main() { gl_FragColor = texture2D(uSource, vUV); }
  """
}
