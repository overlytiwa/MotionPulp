package app.motionpulp.export

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.roundToInt

@UnstableApi
internal class ClipNoiseGate : BaseAudioProcessor() {
  private var cutoff = 0.0
  private var attack = 0.0
  private var release = 0.0
  private var envelope = 0.0
  private var gain = 1.0
  private var previous = DoubleArray(0)
  private var filtered = DoubleArray(0)

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
    val rate = inputAudioFormat.sampleRate.toDouble()
    cutoff = exp(-2 * PI * 78 / rate)
    attack = 1 - exp(-1 / (.008 * rate))
    release = 1 - exp(-1 / (.12 * rate))
    previous = DoubleArray(inputAudioFormat.channelCount)
    filtered = DoubleArray(inputAudioFormat.channelCount)
    return inputAudioFormat
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val output = replaceOutputBuffer(inputBuffer.remaining())
    while (inputBuffer.remaining() >= 2 * previous.size && previous.isNotEmpty()) {
      var peak = 0.0
      for (channel in previous.indices) {
        val value = inputBuffer.short / 32768.0
        filtered[channel] = cutoff * (filtered[channel] + value - previous[channel])
        previous[channel] = value
        peak = maxOf(peak, abs(filtered[channel]))
      }
      envelope += (peak - envelope) * if (peak > envelope) attack else release
      val knee = ((envelope - .012) / .032).coerceIn(0.0, 1.0)
      val target = .18 + .82 * knee * knee * (3 - 2 * knee)
      gain += (target - gain) * if (target > gain) attack else release
      for (value in filtered) output.putShort((value * gain * 32768).roundToInt().coerceIn(-32768, 32767).toShort())
    }
    inputBuffer.position(inputBuffer.limit())
    output.flip()
  }
}
