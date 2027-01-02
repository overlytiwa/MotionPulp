package app.motionpulp.export

import android.net.Uri
import android.media.MediaMetadataRetriever
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.AudioFormat
import java.nio.ByteOrder
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Typeface
import android.util.Pair
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.core.view.WindowCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.effect.Presentation
import androidx.media3.effect.Crop
import androidx.media3.effect.MatrixTransformation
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
import expo.modules.kotlin.functions.Queues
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
  @Field var crop: ClipCrop? = null
  @Field var opacity: Double = 1.0
  @Field var rotation: Double = 0.0
  @Field var mirrorX: Boolean = false
  @Field var mirrorY: Boolean = false
}
class ClipCrop : Record {
  @Field var x: Double = 0.0
  @Field var y: Double = 0.0
  @Field var width: Double = 1.0
  @Field var height: Double = 1.0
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
  @Field var backgroundColor: String = "#000000"
  @Field var backgroundImageUri: String? = null
}

@OptIn(markerClass = [UnstableApi::class])
class MotionPulpExportModule : Module() {
  private fun cssColor(value: String): Int = Color.parseColor(if (value.length == 9) "#${value.takeLast(2)}${value.substring(1, 7)}" else value)
  private fun mediaItem(uri: String, startMs: Long, sourceDurationMs: Long): MediaItem {
    require(uri.startsWith("file://") && startMs >= 0 && sourceDurationMs > 0) { "Invalid local media range" }
    return MediaItem.Builder().setUri(Uri.parse(uri))
      .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(startMs).setEndPositionMs(startMs + sourceDurationMs).build()).build()
  }

  private fun renderAudio(source: String, destination: String, clean: Boolean, promise: Promise) {
    val context = appContext.reactContext
    val input = Uri.parse(source)
    val output = Uri.parse(destination).takeIf { it.scheme == "file" }?.path?.let(::File)
    if (context == null || input.scheme != "file" || output == null || output.exists()) {
      promise.reject("AUDIO", "Choose readable local media and a new audio file", null)
      return
    }
    Handler(Looper.getMainLooper()).post {
      try {
        val edit = EditedMediaItem.Builder(MediaItem.fromUri(input)).setRemoveVideo(true)
        if (clean) edit.setEffects(Effects(listOf(ClipNoiseGate()), emptyList()))
        val sequence = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO)).addItem(edit.build()).build()
        Transformer.Builder(context).setAudioMimeType(MimeTypes.AUDIO_AAC)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              if (output.length() > 0) promise.resolve(null)
              else promise.reject("AUDIO", "This clip has no audio track", null)
            }
            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
              output.delete()
              promise.reject("AUDIO", exportException.message ?: "Could not render audio", exportException)
            }
          }).build().start(Composition.Builder(sequence).build(), output.absolutePath)
      } catch (error: Exception) {
        output.delete()
        promise.reject("AUDIO", error.message ?: "Could not render audio", error)
      }
    }
  }

  private fun editedItem(media: MediaItem, speed: Double, volume: Double, frameRate: Int = 0, videoEffects: List<Effect> = emptyList()): EditedMediaItem {
    val builder = EditedMediaItem.Builder(media)
    if (frameRate > 0) builder.setFrameRate(frameRate)
    if (speed != 1.0) builder.setSpeed(object : SpeedProvider {
      override fun getSpeed(timeUs: Long): Float = speed.toFloat()
      override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
    })
    val audioEffects = if (volume != 1.0) listOf(GainProcessor(object : GainProcessor.GainProvider {
      override fun getGainFactorAtSamplePosition(samplePosition: Long, sampleRate: Int): Float = volume.toFloat()
      override fun isUnityUntil(samplePosition: Long, sampleRate: Int): Long = C.TIME_UNSET
    })) else emptyList()
    if (audioEffects.isNotEmpty() || videoEffects.isNotEmpty()) builder.setEffects(Effects(audioEffects, videoEffects))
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
      color = cssColor(layer.color); textSize = fontPx; textAlign = Paint.Align.CENTER
      if (layer.fontUri.startsWith("file://")) {
        val fontFile = File(Uri.parse(layer.fontUri).path ?: "")
        if (fontFile.isFile) typeface = Typeface.createFromFile(fontFile)
      }
    }
    val stroke = Paint(fill).apply { color = cssColor(layer.strokeColor); style = Paint.Style.STROKE; strokeWidth = (layer.strokeWidth * 2.5).toFloat() }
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

    AsyncFunction("setNavigationBarAppearanceAsync") { dark: Boolean ->
      val window = appContext.currentActivity?.window
      if (window != null) {
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !dark
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("audioPeaksAsync") { uri: String, start: Double, duration: Double, buckets: Int ->
      require(start.isFinite() && start >= 0 && duration.isFinite() && duration in 0.02..12.0 && buckets in 1..160)
      val context = requireNotNull(appContext.reactContext)
      val parsed = Uri.parse(uri)
      require(parsed.scheme == "file")
      val extractor = MediaExtractor()
      var decoder: MediaCodec? = null
      val peaks = FloatArray(buckets)
      try {
        extractor.setDataSource(context, parsed, null)
        val track = (0 until extractor.trackCount).firstOrNull { index ->
          extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        }
        if (track == null) emptyList<Double>()
        else {
          val format = extractor.getTrackFormat(track)
          extractor.selectTrack(track)
          val sourceStart = (start * 1_000_000).toLong()
          val sourceEnd = sourceStart + (duration * 1_000_000).toLong()
          extractor.seekTo(sourceStart, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
          val codec = MediaCodec.createDecoderByType(requireNotNull(format.getString(MediaFormat.KEY_MIME)))
          decoder = codec
          codec.configure(format, null, null, 0)
          codec.start()
          var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          var pcm = AudioFormat.ENCODING_PCM_16BIT
          val info = MediaCodec.BufferInfo()
          var sentEnd = false
          var receivedEnd = false
          val deadline = android.os.SystemClock.elapsedRealtime() + 3000
          while (!receivedEnd && android.os.SystemClock.elapsedRealtime() < deadline) {
            if (!sentEnd) {
              val input = codec.dequeueInputBuffer(4000)
              if (input >= 0) {
                val ts = extractor.sampleTime
                val data = requireNotNull(codec.getInputBuffer(input))
                val size = if (ts >= 0 && ts <= sourceEnd + 50_000) extractor.readSampleData(data, 0) else -1
                if (size < 0) {
                  codec.queueInputBuffer(input, 0, 0, sourceEnd, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                  sentEnd = true
                } else {
                  codec.queueInputBuffer(input, 0, size, ts, 0)
                  extractor.advance()
                }
              }
            }
            val output = codec.dequeueOutputBuffer(info, 4000)
            if (output == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
              val out = codec.outputFormat
              rate = out.getInteger(MediaFormat.KEY_SAMPLE_RATE)
              channels = out.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
              if (out.containsKey(MediaFormat.KEY_PCM_ENCODING)) pcm = out.getInteger(MediaFormat.KEY_PCM_ENCODING)
              require(pcm == AudioFormat.ENCODING_PCM_16BIT || pcm == AudioFormat.ENCODING_PCM_FLOAT)
            } else if (output >= 0) {
              val data = codec.getOutputBuffer(output)?.order(ByteOrder.nativeOrder())
              if (data != null && info.size > 0) {
                data.position(info.offset)
                data.limit(info.offset + info.size)
                val bytes = if (pcm == AudioFormat.ENCODING_PCM_FLOAT) 4 else 2
                var frame = 0L
                while (data.remaining() >= channels * bytes) {
                  val ts = info.presentationTimeUs + frame * 1_000_000L / rate
                  val bucket = (((ts - sourceStart) * buckets) / (sourceEnd - sourceStart)).toInt()
                  for (channel in 0 until channels) {
                    val sample = if (bytes == 4) kotlin.math.abs(data.float) else kotlin.math.abs(data.short.toInt()) / 32768f
                    if (ts >= sourceStart && bucket in peaks.indices) peaks[bucket] = maxOf(peaks[bucket], sample)
                  }
                  frame++
                }
              }
              receivedEnd = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
              codec.releaseOutputBuffer(output, false)
            }
          }
          if (!receivedEnd) throw IllegalStateException("Audio waveform decoding timed out")
          peaks.map { it.toDouble().coerceIn(0.0, 1.0) }
        }
      } finally { decoder?.release(); extractor.release() }
    }
    AsyncFunction("mediaDurationAsync") { uri: String ->
      val context = requireNotNull(appContext.reactContext)
      val file = Uri.parse(uri)
      require(file.scheme == "file") { "Choose a local audio file" }
      val reader = MediaMetadataRetriever()
      try {
        reader.setDataSource(context, file)
        val duration = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()
        require(duration != null && duration > 0) { "The audio file has no duration" }
        duration / 1000
      } finally { reader.release() }
    }
    AsyncFunction("extractAudioAsync") { source: String, destination: String, promise: Promise ->
      renderAudio(source, destination, false, promise)
    }
    AsyncFunction("cleanAudioAsync") { source: String, destination: String, promise: Promise ->
      renderAudio(source, destination, true, promise)
    }
    AsyncFunction("writeFreezeClipAsync") { source: String, time: Double, destination: String, promise: Promise ->
      val context = appContext.reactContext
      val input = Uri.parse(source)
      val output = Uri.parse(destination).takeIf { it.scheme == "file" }?.path?.let(::File)
      if (context == null || input.scheme != "file" || output == null || output.exists() || !time.isFinite() || time < 0) {
        promise.reject("FREEZE", "Choose a frame from a local video", null); return@AsyncFunction
      }
      Thread {
        val picture = File(context.cacheDir, "motionpulp-freeze-${UUID.randomUUID()}.png")
        val reader = MediaMetadataRetriever()
        try {
          reader.setDataSource(context, input)
          val frame = requireNotNull(reader.getFrameAtTime((time * 1_000_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST)) { "Could not decode the frame" }
          val scale = minOf(1.0, 1920.0 / maxOf(frame.width, frame.height))
          val width = maxOf(2, (frame.width * scale).toInt() / 2 * 2)
          val height = maxOf(2, (frame.height * scale).toInt() / 2 * 2)
          try { FileOutputStream(picture).use { require(frame.compress(Bitmap.CompressFormat.PNG, 100, it)) { "Could not save the still frame" } } }
          finally { frame.recycle() }
          Handler(Looper.getMainLooper()).post {
            try {
              val source = MediaItem.Builder().setUri(Uri.fromFile(picture)).setImageDurationMs(3000).build()
              val still = editedItem(source, 1.0, 1.0, 30, listOf(Presentation.createForWidthAndHeight(width, height, Presentation.LAYOUT_STRETCH_TO_FIT)))
              val sequence = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_VIDEO)).addItem(still).build()
              Transformer.Builder(context).setVideoMimeType(MimeTypes.VIDEO_H264).addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) { picture.delete(); promise.resolve(null) }
                override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                  picture.delete(); output.delete(); promise.reject("FREEZE", exportException.message ?: "Could not write the freeze clip", exportException)
                }
              }).build().start(Composition.Builder(sequence).build(), output.absolutePath)
            } catch (error: Exception) {
              picture.delete(); output.delete(); promise.reject("FREEZE", error.message ?: "Could not write the freeze clip", error)
            }
          }
        } catch (error: Exception) { picture.delete(); promise.reject("FREEZE", error.message ?: "Could not get the selected frame", error) }
        finally { reader.release() }
      }.start()
    }
    AsyncFunction("videoDisplaySizeAsync") { uri: String ->
      val context = requireNotNull(appContext.reactContext)
      val parsed = Uri.parse(uri)
      require(parsed.scheme == "file") { "Choose local video" }
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, parsed)
        val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toInt() ?: 0
        val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toInt() ?: 0
        val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toInt() ?: 0
        require(width > 0 && height > 0) { "Video dimensions are unavailable" }
        if (rotation % 180 != 0) mapOf("width" to height, "height" to width)
        else mapOf("width" to width, "height" to height)
      } finally { retriever.release() }
    }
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
            val effects = if (layer.kind == "text") emptyList() else listOf(Presentation.createForWidthAndHeight(plan.width, plan.height, Presentation.LAYOUT_SCALE_TO_FIT))
            val item = editedItem(media, if (layer.kind == "video") layer.speed else 1.0, if (layer.kind == "video") layer.volume else 1.0, if (layer.kind == "video") 0 else 30, effects)
            val types = if (layer.kind == "video") setOf(C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_AUDIO) else setOf(C.TRACK_TYPE_VIDEO)
            val sequence = EditedMediaItemSequence.Builder(types)
            if (layer.startMs > 0) sequence.addGap(layer.startMs * 1000)
            sequence.addItem(item)
            val tail = plan.durationMs - layer.startMs - layer.durationMs
            if (tail > 0) sequence.addGap(tail * 1000)
            sequences.add(sequence.build())
          }
          val mainItems = plan.clips.map { clip ->
            val effects = mutableListOf<Effect>()
            clip.crop?.let { rect ->
              effects.add(Crop((2 * rect.x - 1).toFloat(), (2 * (rect.x + rect.width) - 1).toFloat(),
                              (1 - 2 * (rect.y + rect.height)).toFloat(), (1 - 2 * rect.y).toFloat()))
            }
            val presentation = Presentation.createForWidthAndHeight(plan.width, plan.height, Presentation.LAYOUT_SCALE_TO_FIT)
            effects.add(presentation)
            if (clip.rotation != 0.0 || clip.mirrorX || clip.mirrorY) {
              val angle = -clip.rotation * Math.PI / 180
              val cosine = kotlin.math.cos(angle).toFloat()
              val sine = kotlin.math.sin(angle).toFloat()
              val aspect = plan.width.toFloat() / plan.height
              val horizontal = if (clip.mirrorX) -1f else 1f
              val vertical = if (clip.mirrorY) -1f else 1f
              val matrix = Matrix().apply {
                setValues(floatArrayOf(cosine * horizontal, -sine * vertical / aspect, 0f,
                  sine * horizontal * aspect, cosine * vertical, 0f, 0f, 0f, 1f))
              }
              effects.add(MatrixTransformation { matrix })
            }
            editedItem(mediaItem(clip.uri, clip.sourceStartMs, clip.sourceDurationMs), clip.speed, clip.volume, videoEffects = effects)
          }
          sequences.add(EditedMediaItemSequence.withAudioAndVideoFrom(mainItems))
          val backgroundImage = plan.backgroundImageUri
          if (backgroundImage != null || !plan.backgroundColor.equals("#000000", ignoreCase = true) || plan.clips.any { it.opacity < 1.0 }) {
            val (uri, layout) = if (backgroundImage != null) {
              val image = Uri.parse(backgroundImage)
              require(image.scheme == "file" && image.path?.let { File(it).isFile } == true) { "The canvas background image is no longer available." }
              image to Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
            } else {
              val backdrop = File(context.cacheDir, "motionpulp-background-${UUID.randomUUID()}.png")
              temporary.add(backdrop)
              val bitmap = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
              try {
                bitmap.eraseColor(Color.parseColor(plan.backgroundColor))
                FileOutputStream(backdrop).use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
              } finally { bitmap.recycle() }
              Uri.fromFile(backdrop) to Presentation.LAYOUT_STRETCH_TO_FIT
            }
            val media = MediaItem.Builder().setUri(uri).setImageDurationMs(plan.durationMs).build()
            val image = editedItem(media, 1.0, 1.0, 30, listOf(Presentation.createForWidthAndHeight(plan.width, plan.height, layout)))
            sequences.add(EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_VIDEO)).addItem(image).build())
          }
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
            private val mainEnds = plan.clips.runningFold(0L) { at, clip -> at + clip.durationMs }.drop(1)
            override fun getOutputSize(inputSizes: List<Size>): Size = Size(plan.width, plan.height)
            override fun getOverlaySettings(inputId: Int, presentationTimeUs: Long): OverlaySettings {
              if (inputId == videoLayers.size) return object : OverlaySettings {
                override fun getAlphaScale(): Float {
                  val index = mainEnds.indexOfFirst { presentationTimeUs / 1000 < it }.takeIf { it >= 0 } ?: plan.clips.lastIndex
                  return plan.clips[index].opacity.toFloat()
                }
              }
              if (inputId > videoLayers.size) return object : OverlaySettings {}
              val layer = videoLayers[inputId]
              return object : OverlaySettings {
                override fun getAlphaScale(): Float = if (presentationTimeUs / 1000 in layer.startMs until layer.startMs + layer.durationMs) layer.opacity.toFloat() else 0f
                override fun getBackgroundFrameAnchor(): Pair<Float, Float> = Pair.create((layer.x * 2 - 1).toFloat(), (1 - layer.y * 2).toFloat())
                override fun getScale(): Pair<Float, Float> {
                  val base = if (layer.kind == "text") .55 else .18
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
