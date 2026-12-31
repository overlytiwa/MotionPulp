package app.motionpulp.export

import android.net.Uri
import android.media.MediaMetadataRetriever
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.util.Pair
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.C
import androidx.media3.common.OverlaySettings
import androidx.media3.common.VideoCompositorSettings
import androidx.media3.common.util.Size
import androidx.media3.common.audio.GainProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

class ExportClip : Record {
  @Field var uri: String = ""
  @Field var sourceStartMs: Long = 0
  @Field var sourceDurationMs: Long = 0
  @Field var durationMs: Long = 0
  @Field var speed: Double = 1.0
  @Field var volume: Double = 1.0
}
class ExportLayer : Record {
  @Field var kind: String = ""
  @Field var uri: String = ""
  @Field var startMs: Long = 0
  @Field var durationMs: Long = 0
  @Field var sourceStartMs: Long = 0
  @Field var sourceDurationMs: Long = 0
  @Field var speed: Double = 1.0
  @Field var volume: Double = 1.0
  @Field var opacity: Double = 1.0
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var scale: Double = 1.0
  @Field var rotation: Double = 0.0
  @Field var mirrorX: Boolean = false
  @Field var mirrorY: Boolean = false
  @Field var z: Int = 0
  @Field var text: String = ""
  @Field var fontUri: String = ""
  @Field var fontSize: Double = 27.0
  @Field var color: String = "#FFFFFF"
  @Field var strokeColor: String = "#000000"
  @Field var strokeWidth: Double = 0.0
}
class ExportComposition : Record {
  @Field var clips: List<ExportClip> = emptyList()
  @Field var layers: List<ExportLayer> = emptyList()
  @Field var durationMs: Long = 0
  @Field var width: Int = 0
  @Field var height: Int = 0
}

@OptIn(markerClass = [UnstableApi::class])
class MotionPulpExportModule : Module() {
  private fun mediaItem(uri: String, startMs: Long, sourceDurationMs: Long): MediaItem {
    require(uri.startsWith("file://") && startMs >= 0 && sourceDurationMs > 0) { "Invalid local media range" }
    return MediaItem.Builder().setUri(Uri.parse(uri))
      .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(startMs).setEndPositionMs(startMs + sourceDurationMs).build()).build()
  }

  private fun editedItem(media: MediaItem, speed: Double, volume: Double, frameRate: Int = 0): EditedMediaItem {
    val builder = EditedMediaItem.Builder(media)
    if (frameRate > 0) builder.setFrameRate(frameRate)
    if (speed != 1.0) builder.setSpeed(object : SpeedProvider {
      override fun getSpeed(timeUs: Long): Float = speed.toFloat()
      override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
    })
    if (volume != 1.0) builder.setEffects(Effects(listOf(GainProcessor(object : GainProcessor.GainProvider {
      override fun getGainFactorAtSamplePosition(samplePosition: Long, sampleRate: Int): Float = volume.toFloat()
      override fun isUnityUntil(samplePosition: Long, sampleRate: Int): Long = C.TIME_UNSET
    })), emptyList()))
    return builder.build()
  }

  private fun textImage(layer: ExportLayer, context: android.content.Context): File {
    require(layer.text.isNotBlank()) { "Text layer is empty" }
    val width = 1024
    val fontPx = (layer.fontSize * 2.5).toFloat().coerceIn(16f, 400f)
    val lines = layer.text.lines().take(12)
    val height = maxOf(256, minOf(4096, (lines.size * fontPx * 1.35f + 64).toInt()))
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor(layer.color); textSize = fontPx; textAlign = Paint.Align.CENTER
      if (layer.fontUri.startsWith("file://")) {
        val fontFile = File(Uri.parse(layer.fontUri).path ?: "")
        if (fontFile.isFile) typeface = Typeface.createFromFile(fontFile)
      }
    }
    val stroke = Paint(fill).apply { color = Color.parseColor(layer.strokeColor); style = Paint.Style.STROKE; strokeWidth = (layer.strokeWidth * 2.5).toFloat() }
    var baseline = (height - lines.size * fontPx * 1.3f) / 2f + fontPx
    for (line in lines) {
      if (layer.strokeWidth > 0) canvas.drawText(line, width / 2f, baseline, stroke)
      canvas.drawText(line, width / 2f, baseline, fill)
      baseline += fontPx * 1.3f
    }
    val file = File(context.cacheDir, "motionpulp-text-${UUID.randomUUID()}.png")
    FileOutputStream(file).use { stream -> if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)) throw IllegalStateException("Text render failed") }
    bitmap.recycle()
    return file
  }

  override fun definition() = ModuleDefinition {
    Name("MotionPulpExport")
    AsyncFunction("exportVideoAsync") { clips: List<ExportClip>, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) { promise.reject("CONTEXT", "Android context is unavailable", null); return@AsyncFunction }
      if (clips.isEmpty()) { promise.reject("EMPTY", "No clips to export", null); return@AsyncFunction }
      Handler(Looper.getMainLooper()).post {
        try {
          val edits = clips.map { clip ->
            if (!clip.uri.startsWith("file://") || clip.sourceStartMs < 0 || clip.sourceDurationMs <= 0 || clip.durationMs <= 0 || clip.speed !in 0.25..4.0 || clip.volume !in 0.0..1.0) {
              throw IllegalArgumentException("Invalid local clip source or trim")
            }
            val media = MediaItem.Builder()
              .setUri(Uri.parse(clip.uri))
              .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(clip.sourceStartMs)
                .setEndPositionMs(clip.sourceStartMs + clip.sourceDurationMs)
                .build())
              .build()
            val builder = EditedMediaItem.Builder(media)
            if (clip.speed != 1.0) builder.setSpeed(object : SpeedProvider {
              override fun getSpeed(timeUs: Long): Float = clip.speed.toFloat()
              override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
            })
            if (clip.volume != 1.0) builder.setEffects(Effects(listOf(GainProcessor(object : GainProcessor.GainProvider {
              override fun getGainFactorAtSamplePosition(samplePosition: Long, sampleRate: Int): Float = clip.volume.toFloat()
              override fun isUnityUntil(samplePosition: Long, sampleRate: Int): Long = C.TIME_UNSET
            })), emptyList()))
            builder.build()
          }
          val sequence = EditedMediaItemSequence.withAudioAndVideoFrom(edits)
          val composition = Composition.Builder(sequence).build()
          val output = File(context.cacheDir, "motionpulp-${UUID.randomUUID()}.mp4")
          val transformer = Transformer.Builder(context)
            .addListener(object : Transformer.Listener {
              override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                promise.resolve(Uri.fromFile(output).toString())
              }
              override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                output.delete()
                promise.reject("EXPORT", exportException.message ?: "Video export failed", exportException)
              }
            }).build()
          transformer.start(composition, output.absolutePath)
        } catch (error: Exception) {
          promise.reject("EXPORT", error.message ?: "Video export failed", error)
        }
      }
    }
    AsyncFunction("exportCompositionAsync") { plan: ExportComposition, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) { promise.reject("CONTEXT", "Android context is unavailable", null); return@AsyncFunction }
      if (plan.clips.isEmpty() || plan.durationMs <= 0 || plan.width <= 0 || plan.height <= 0) {
        promise.reject("PLAN", "Invalid layered export plan", null); return@AsyncFunction
      }
      Handler(Looper.getMainLooper()).post {
        val temporary = mutableListOf<File>()
        try {
          val videoLayers = plan.layers.filter { it.kind != "audio" }.sortedByDescending { it.z }
          val sequences = mutableListOf<EditedMediaItemSequence>()
          for (layer in videoLayers) {
            val uri = when (layer.kind) {
              "text" -> textImage(layer, context).also { temporary.add(it) }.let { Uri.fromFile(it).toString() }
              "video", "image" -> layer.uri
              else -> throw IllegalArgumentException("Unsupported visual layer")
            }
            require(uri.startsWith("file://") && layer.startMs >= 0 && layer.durationMs > 0 && layer.startMs + layer.durationMs <= plan.durationMs + 20) { "Invalid visual layer range" }
            val media = if (layer.kind == "video") mediaItem(uri, layer.sourceStartMs, layer.sourceDurationMs)
              else MediaItem.Builder().setUri(Uri.parse(uri)).setImageDurationMs(layer.durationMs).build()
            val item = editedItem(media, if (layer.kind == "video") layer.speed else 1.0, if (layer.kind == "video") layer.volume else 1.0, if (layer.kind == "video") 0 else 30)
            val types = if (layer.kind == "video") setOf(C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_AUDIO) else setOf(C.TRACK_TYPE_VIDEO)
            val sequence = EditedMediaItemSequence.Builder(types)
            if (layer.startMs > 0) sequence.addGap(layer.startMs * 1000)
            sequence.addItem(item)
            val tail = plan.durationMs - layer.startMs - layer.durationMs
            if (tail > 0) sequence.addGap(tail * 1000)
            sequences.add(sequence.build())
          }
          val mainItems = plan.clips.map { clip -> editedItem(mediaItem(clip.uri, clip.sourceStartMs, clip.sourceDurationMs), clip.speed, clip.volume) }
          sequences.add(EditedMediaItemSequence.withAudioAndVideoFrom(mainItems))
          for (layer in plan.layers.filter { it.kind == "audio" }) {
            require(layer.uri.startsWith("file://") && layer.startMs >= 0 && layer.durationMs > 0) { "Invalid audio layer" }
            val sequence = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
            if (layer.startMs > 0) sequence.addGap(layer.startMs * 1000)
            sequence.addItem(editedItem(mediaItem(layer.uri, layer.sourceStartMs, layer.sourceDurationMs), layer.speed, layer.volume))
            val tail = plan.durationMs - layer.startMs - layer.durationMs
            if (tail > 0) sequence.addGap(tail * 1000)
            sequences.add(sequence.build())
          }
          val compositor = object : VideoCompositorSettings {
            override fun getOutputSize(inputSizes: List<Size>): Size = Size(plan.width, plan.height)
            override fun getOverlaySettings(inputId: Int, presentationTimeUs: Long): OverlaySettings {
              if (inputId >= videoLayers.size) return object : OverlaySettings {}
              val layer = videoLayers[inputId]
              return object : OverlaySettings {
                override fun getAlphaScale(): Float = if (presentationTimeUs / 1000 in layer.startMs until layer.startMs + layer.durationMs) layer.opacity.toFloat() else 0f
                override fun getBackgroundFrameAnchor(): Pair<Float, Float> = Pair.create((layer.x * 2 - 1).toFloat(), (1 - layer.y * 2).toFloat())
                override fun getScale(): Pair<Float, Float> {
                  val base = if (layer.kind == "text") .55 else .42
                  return Pair.create((base * layer.scale * if (layer.mirrorX) -1 else 1).toFloat(), (base * layer.scale * if (layer.mirrorY) -1 else 1).toFloat())
                }
                override fun getRotationDegrees(): Float = -layer.rotation.toFloat()
              }
            }
          }
          val composition = Composition.Builder(sequences).setVideoCompositorSettings(compositor).build()
          val output = File(context.cacheDir, "motionpulp-${UUID.randomUUID()}.mp4")
          Transformer.Builder(context).addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              temporary.forEach { it.delete() }
              promise.resolve(Uri.fromFile(output).toString())
            }
            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
              temporary.forEach { it.delete() }; output.delete()
              promise.reject("EXPORT", exportException.message ?: "Layered video export failed", exportException)
            }
          }).build().start(composition, output.absolutePath)
        } catch (error: Exception) {
          temporary.forEach { it.delete() }
          promise.reject("EXPORT", error.message ?: "Layered video export failed", error)
        }
      }
    }
    AsyncFunction("sampleVideoFramesAsync") { uri: String, times: List<Double>, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) { promise.reject("CONTEXT", "Android context is unavailable", null); return@AsyncFunction }
      if (!uri.startsWith("file://") || times.isEmpty() || times.size > 6 || times.any { !it.isFinite() || it < 0 }) {
        promise.reject("FRAMES", "Choose up to six valid timestamps from a local video", null); return@AsyncFunction
      }
      Thread {
        val outputs = mutableListOf<File>()
        val retriever = MediaMetadataRetriever()
        try {
          retriever.setDataSource(context, Uri.parse(uri))
          for (time in times) {
            val original = retriever.getFrameAtTime((time * 1_000_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
              ?: throw IllegalStateException("Could not decode a video frame")
            val ratio = minOf(384.0 / original.width, 384.0 / original.height, 1.0)
            val frame = if (ratio < 1.0) Bitmap.createScaledBitmap(original, maxOf(1, (original.width * ratio).toInt()), maxOf(1, (original.height * ratio).toInt()), true) else original
            val output = File(context.cacheDir, "motionpulp-frame-${UUID.randomUUID()}.jpg")
            FileOutputStream(output).use { stream -> if (!frame.compress(Bitmap.CompressFormat.JPEG, 78, stream)) throw IllegalStateException("Could not save a video frame") }
            if (frame !== original) frame.recycle()
            original.recycle()
            outputs.add(output)
          }
          promise.resolve(outputs.map { Uri.fromFile(it).toString() })
        } catch (error: Exception) {
          outputs.forEach { it.delete() }
          promise.reject("FRAMES", error.message ?: "Frame sampling failed", error)
        } finally { retriever.release() }
      }.start()
    }
    AsyncFunction("sampleImageAsync") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) { promise.reject("CONTEXT", "Android context is unavailable", null); return@AsyncFunction }
      val parsed = Uri.parse(uri)
      if (parsed.scheme != "file" || parsed.path == null) { promise.reject("IMAGE", "Choose a local image", null); return@AsyncFunction }
      Thread {
        try {
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeFile(parsed.path, bounds)
          if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("Image could not be decoded")
          var sample = 1
          while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 768) sample *= 2
          val original = BitmapFactory.decodeFile(parsed.path, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw IllegalArgumentException("Image could not be decoded")
          val ratio = minOf(384.0 / original.width, 384.0 / original.height, 1.0)
          val frame = if (ratio < 1.0) Bitmap.createScaledBitmap(original, maxOf(1, (original.width * ratio).toInt()), maxOf(1, (original.height * ratio).toInt()), true) else original
          val output = File(context.cacheDir, "motionpulp-image-${UUID.randomUUID()}.jpg")
          FileOutputStream(output).use { stream -> if (!frame.compress(Bitmap.CompressFormat.JPEG, 82, stream)) throw IllegalStateException("Could not save image sample") }
          if (frame !== original) frame.recycle()
          original.recycle()
          promise.resolve(Uri.fromFile(output).toString())
        } catch (error: Exception) { promise.reject("IMAGE", error.message ?: "Image sampling failed", error) }
      }.start()
    }
  }
}
