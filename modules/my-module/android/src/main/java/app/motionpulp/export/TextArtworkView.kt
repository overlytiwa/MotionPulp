package app.motionpulp.export

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.TextView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File

class TextArtwork : Record {
  @Field var text: String = ""
  @Field var fontUri: String = ""
  @Field var fontSize: Double = 27.0
  @Field var color: String = "#FFFFFF"
  @Field var strokeColor: String = "#000000"
  @Field var strokeWidth: Double = 0.0
  @Field var letterSpacing: Double = 0.0
  @Field var lineHeightRatio: Double = 1.1
  @Field var shadowColor: String = "#000000"
  @Field var shadowRadius: Double = 4.0

  private fun parseColor(value: String): Int =
    Color.parseColor(if (value.length == 9) "#${value.takeLast(2)}${value.substring(1, 7)}" else value)

  internal fun layout(label: TextView, width: Int, scale: Float) {
    label.gravity = Gravity.CENTER
    label.includeFontPadding = false
    label.maxLines = 12
    label.setTextSize(TypedValue.COMPLEX_UNIT_PX, (fontSize * scale).toFloat().coerceAtLeast(1f))
    label.letterSpacing = (letterSpacing / fontSize.coerceAtLeast(1.0)).toFloat()
    label.setLineSpacing(0f, lineHeightRatio.toFloat())
    if (label.tag != fontUri || label.typeface == null) {
      val font = Uri.parse(fontUri).takeIf { it.scheme == "file" }?.path?.let(::File)
      label.typeface = if (font?.isFile == true) Typeface.createFromFile(font) else Typeface.DEFAULT_BOLD
      label.tag = fontUri
    }
    label.text = text
    label.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
    label.layout(0, 0, width, label.measuredHeight)
  }

  internal fun draw(label: TextView, canvas: Canvas, box: RectF, scale: Float) {
    val layout = label.layout ?: return
    val paint = layout.paint
    val save = canvas.save()
    try {
      canvas.clipRect(box)
      canvas.translate(box.left, box.centerY() - layout.height * .5f)
      if (strokeWidth > 0) {
        paint.style = Paint.Style.STROKE
        paint.strokeJoin = Paint.Join.ROUND
        paint.strokeWidth = (strokeWidth * scale).toFloat()
        paint.color = parseColor(strokeColor)
        paint.clearShadowLayer()
        layout.draw(canvas)
      }
      paint.style = Paint.Style.FILL
      paint.color = parseColor(color)
      if (shadowRadius > 0) paint.setShadowLayer((shadowRadius * scale).toFloat(), 0f, 0f, parseColor(shadowColor))
      else paint.clearShadowLayer()
      layout.draw(canvas)
    } finally {
      paint.clearShadowLayer()
      canvas.restoreToCount(save)
    }
  }
}

class TextArtworkView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var artwork = TextArtwork()
  var canvasScale = 1.0
  private val label = TextView(context)
  private val density = resources.displayMetrics.density
  private val onGlyphBounds by EventDispatcher()
  private var previousBounds: Pair<Float, Float>? = null
  private val box = RectF()

  init { setWillNotDraw(false) }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    box.set(0f, 0f, w.toFloat(), h.toFloat())
    synchronize()
  }

  fun synchronize() {
    if (width < 1 || height < 1) return
    artwork.layout(label, width, canvasScale.toFloat() * density)
    val textLayout = label.layout ?: return
    val widest = (0 until textLayout.lineCount).maxOfOrNull { textLayout.getLineWidth(it) } ?: 0f
    val bounds = minOf(widest, width.toFloat()) / density to minOf(textLayout.height, height) / density
    if (previousBounds != bounds) {
      previousBounds = bounds
      onGlyphBounds(mapOf("width" to bounds.first, "height" to bounds.second))
    }
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    artwork.draw(label, canvas, box, canvasScale.toFloat() * density)
  }
}
