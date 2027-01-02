package app.motionpulp.export

import android.content.Context
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.TextureView
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.min
import kotlin.math.roundToInt
import java.io.File
import java.util.concurrent.Executors

@UnstableApi
class EffectsPreviewView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var source = ""
  var still = false
  var seconds = 0.0
  var seekRevision = 0
  var playing = false
  var playbackSpeed = 1.0
  var playbackVolume = 1.0
  var visual: VisualSettings? = null
  private val onVideoTime by EventDispatcher()
  private val onVideoEnd by EventDispatcher()
  private val onVideoError by EventDispatcher()
  private val texture = TextureView(context).apply { isOpaque = false }
  private val stillImage = ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_CENTER; visibility = GONE }
  private val imageWorker = Executors.newSingleThreadExecutor()
  private var stillRequest = 0
  private var loadedStill = false
  private val player = ExoPlayer.Builder(context).build()
  private val effect = ClipVisualEffect(VisualSettings())
  private val handler = Handler(Looper.getMainLooper())
  private var loadedSource = ""
  private var appliedSeek = -1
  private var appliedVisual: VisualSettings? = null
  private var ratio = 0f
  private var released = false
  private val redraw = Runnable { if (!released && !player.playWhenReady) player.seekTo(player.currentPosition) }
  private val drawStill = Runnable { renderImage() }
  private val clock = object : Runnable {
    override fun run() {
      if (released) return
      if (player.isPlaying) onVideoTime(mapOf("seconds" to player.currentPosition / 1000.0))
      handler.postDelayed(this, 80)
    }
  }

  init {
    val container = FrameLayout(context)
    container.addView(texture, FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, android.view.Gravity.CENTER))
    container.addView(stillImage, FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(container, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    player.setVideoTextureView(texture)
    player.setVideoEffects(listOf(effect))
    player.addListener(object : Player.Listener {
      override fun onVideoSizeChanged(videoSize: VideoSize) {
        if (videoSize.width > 0 && videoSize.height > 0) {
          ratio = videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
          fitTexture()
        }
      }
      override fun onPlaybackStateChanged(state: Int) {
        if (state == Player.STATE_ENDED && playing) onVideoEnd(emptyMap())
      }
      override fun onPlayerError(error: PlaybackException) { onVideoError(mapOf("message" to (error.localizedMessage ?: "Could not preview this video."))) }
    })
    handler.post(clock)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    fitTexture()
  }

  private fun fitTexture() {
    if (width <= 0 || height <= 0 || ratio <= 0) return
    val fitWidth = min(width.toFloat(), height * ratio).roundToInt()
    val fitHeight = min(height.toFloat(), width / ratio).roundToInt()
    if (texture.layoutParams.width != fitWidth || texture.layoutParams.height != fitHeight) {
      texture.layoutParams = FrameLayout.LayoutParams(fitWidth, fitHeight, android.view.Gravity.CENTER)
    }
  }

  fun synchronize() {
    if (released) return
    if (still) {
      texture.visibility = GONE
      stillImage.visibility = VISIBLE
      if (!loadedStill) { player.clearMediaItems(); loadedSource = "" }
      if (!loadedStill || loadedSource != source || appliedVisual !== visual) {
        appliedVisual = visual
        loadedSource = source
        handler.removeCallbacks(drawStill)
        handler.postDelayed(drawStill, 35)
      }
      loadedStill = true
      return
    }
    if (loadedStill) { loadedStill = false; loadedSource = ""; stillRequest++ }
    texture.visibility = VISIBLE
    stillImage.visibility = GONE
    if (appliedVisual !== visual) {
      appliedVisual = visual
      effect.settings = visual ?: VisualSettings()
      handler.removeCallbacks(redraw)
      handler.postDelayed(redraw, 35)
    }
    if (source.isEmpty()) { player.clearMediaItems(); loadedSource = ""; return }
    val nextTime = (seconds.coerceAtLeast(0.0) * 1000).toLong()
    if (loadedSource != source) {
      loadedSource = source
      player.setMediaItem(MediaItem.fromUri(Uri.parse(source)), nextTime)
      player.prepare()
      appliedSeek = seekRevision
    } else if (appliedSeek != seekRevision) {
      appliedSeek = seekRevision
      player.seekTo(nextTime)
    }
    val speed = playbackSpeed.coerceIn(.25, 4.0).toFloat()
    if (player.playbackParameters.speed != speed) player.playbackParameters = PlaybackParameters(speed, 1f)
    player.volume = playbackVolume.coerceIn(0.0, 1.0).toFloat()
    player.playWhenReady = playing
  }

  private fun renderImage() {
    if (released || source.isEmpty()) return
    val generation = ++stillRequest
    val path = Uri.parse(source).path ?: return
    val settings = visual
    imageWorker.execute {
      try {
        val bitmap = if (Build.VERSION.SDK_INT >= 28) {
          ImageDecoder.decodeBitmap(ImageDecoder.createSource(File(path))) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val scale = min(1.0, 920.0 / maxOf(info.size.width, info.size.height))
            decoder.setTargetSize(maxOf(1, (info.size.width * scale).roundToInt()), maxOf(1, (info.size.height * scale).roundToInt()))
          }
        } else {
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeFile(path, bounds)
          var sample = 1
          while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 920) sample *= 2
          requireNotNull(BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample }))
        }
        val result = if (settings == null) bitmap else try { ClipVisualEffect(settings).renderStill(context, bitmap) } finally { bitmap.recycle() }
        handler.post { if (!released && generation == stillRequest) stillImage.setImageBitmap(result) else result.recycle() }
      } catch (error: Exception) {
        handler.post { if (!released && generation == stillRequest) onVideoError(mapOf("message" to (error.localizedMessage ?: "Could not preview this image."))) }
      }
    }
  }

  fun release() {
    if (released) return
    released = true
    handler.removeCallbacksAndMessages(null)
    imageWorker.shutdownNow()
    player.release()
  }
}
