package app.motionpulp.export

import android.content.Context
import android.graphics.Bitmap
import android.opengl.EGL14
import android.opengl.GLES20
import androidx.media3.common.VideoFrameProcessingException
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.nio.ByteBuffer

class ClipMask : Record {
  @Field var shape: Int = 0
  @Field var size: Double = 1.0
  @Field var feather: Double = 0.0
}

class VisualSettings : Record {
  @Field var grade: List<Double> = emptyList()
  @Field var mask: ClipMask? = null
  @Field var blur: Double = 0.0
  @Field var warp: Double = 0.0

  fun vectors(): List<FloatArray> = List(6) { row ->
    FloatArray(4) { column -> (grade.getOrNull(row * 4 + column) ?: 0.0).coerceIn(-1.0, 1.0).toFloat() }
  }
}

@UnstableApi
internal class ClipVisualEffect(initial: VisualSettings) : GlEffect {
  @Volatile var settings: VisualSettings = initial

  override fun toGlShaderProgram(context: Context, useHdr: Boolean): BaseGlShaderProgram = object : BaseGlShaderProgram(useHdr, 1) {
    private val program = GlProgram(VERTEX, FRAGMENT)
    private var dimensions = floatArrayOf(1f, 1f)

    override fun configure(inputWidth: Int, inputHeight: Int): Size {
      dimensions = floatArrayOf(inputWidth.toFloat(), inputHeight.toFloat())
      return Size(inputWidth, inputHeight)
    }

    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
      try {
        val visual = settings
        program.use()
        program.setBufferAttribute("aPosition", GlUtil.getNormalizedCoordinateBounds(), 4)
        program.setSamplerTexIdUniform("uTexture", inputTexId, 0)
        program.setFloatsUniform("uSize", dimensions)
        program.setFloatUniform("uTime", (presentationTimeUs % 60_000_000L) / 1_000_000f)
        program.setFloatUniform("uBlur", visual.blur.toFloat())
        program.setFloatUniform("uShear", kotlin.math.tan(visual.warp * Math.PI / 180).toFloat())
        for ((index, values) in visual.vectors().withIndex()) program.setFloatsUniform("uGrade$index", values)
        val mask = visual.mask
        program.setFloatsUniform("uMask", floatArrayOf(mask?.shape?.toFloat() ?: 0f, mask?.size?.toFloat() ?: 1f, mask?.feather?.toFloat() ?: 0f))
        program.bindAttributesAndUniforms()
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GlUtil.checkGlError()
      } catch (error: GlUtil.GlException) {
        throw VideoFrameProcessingException(error, presentationTimeUs)
      }
    }

    override fun release() {
      super.release()
      try { program.delete() } catch (error: GlUtil.GlException) { throw VideoFrameProcessingException(error) }
    }
  }

  fun renderStill(context: Context, original: Bitmap): Bitmap {
    val display = GlUtil.getDefaultEglDisplay()
    val eglContext = GlUtil.createEglContext(display)
    val surface = GlUtil.createFocusedPlaceholderEglSurface(eglContext, display)
    val shader = toGlShaderProgram(context, false)
    val width = original.width
    val height = original.height
    val input = GlUtil.createTexture(original)
    val result = GlUtil.createTexture(width, height, false)
    val framebuffer = GlUtil.createFboForTexture(result)
    try {
      GlUtil.focusFramebufferUsingCurrentContext(framebuffer, width, height)
      shader.configure(width, height)
      shader.drawFrame(input, 0)
      val rgba = ByteBuffer.allocateDirect(width * height * 4)
      GLES20.glReadPixels(0, 0, width, height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, rgba)
      GlUtil.checkGlError()
      val argb = IntArray(width * height) {
        val red = rgba.get().toInt() and 255
        val green = rgba.get().toInt() and 255
        val blue = rgba.get().toInt() and 255
        val alpha = rgba.get().toInt() and 255
        (alpha shl 24) or (red shl 16) or (green shl 8) or blue
      }
      return Bitmap.createBitmap(argb, width, height, Bitmap.Config.ARGB_8888)
    } finally {
      shader.release()
      GlUtil.deleteFbo(framebuffer)
      GlUtil.deleteTexture(input)
      GlUtil.deleteTexture(result)
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
      EGL14.eglDestroyContext(display, eglContext)
      EGL14.eglReleaseThread()
    }
  }

  private companion object {
    const val VERTEX = """
      attribute vec4 aPosition;
      varying vec2 vUV;
      void main() {
        gl_Position = aPosition;
        vUV = aPosition.xy * 0.5 + 0.5;
      }
    """
    const val FRAGMENT = """
      precision highp float;
      varying vec2 vUV;
      uniform sampler2D uTexture;
      uniform vec2 uSize;
      uniform float uTime;
      uniform float uBlur;
      uniform float uShear;
      uniform vec4 uGrade0, uGrade1, uGrade2, uGrade3, uGrade4, uGrade5;
      uniform vec3 uMask;

      void main() {
        vec2 sampleUV = vec2(vUV.x + uShear * (vUV.y - 0.5) * uSize.y / uSize.x, vUV.y);
        vec4 inputPixel = texture2D(uTexture, sampleUV);
        vec3 rgb = inputPixel.rgb;
        vec2 pixel = 1.0 / uSize;
        if (uBlur > 0.0) {
          vec2 step = 0.04 * uBlur * min(uSize.x, uSize.y) * pixel;
          vec2 x = vec2(step.x, 0.0), yAxis = vec2(0.0, step.y);
          rgb = rgb * 0.16
              + 0.12 * (texture2D(uTexture, vUV + x).rgb + texture2D(uTexture, vUV - x).rgb
                       + texture2D(uTexture, vUV + yAxis).rgb + texture2D(uTexture, vUV - yAxis).rgb)
              + 0.06 * (texture2D(uTexture, vUV + x + yAxis).rgb + texture2D(uTexture, vUV + x - yAxis).rgb
                       + texture2D(uTexture, vUV - x + yAxis).rgb + texture2D(uTexture, vUV - x - yAxis).rgb)
              + 0.03 * (texture2D(uTexture, vUV + 2.0 * x).rgb + texture2D(uTexture, vUV - 2.0 * x).rgb
                       + texture2D(uTexture, vUV + 2.0 * yAxis).rgb + texture2D(uTexture, vUV - 2.0 * yAxis).rgb);
        }
        float sharpness = uGrade1.x * 0.40 + uGrade1.y * 0.19;
        if (abs(sharpness) > 0.0001) {
          vec2 tap = pixel * mix(1.0, 3.0, abs(uGrade1.y));
          vec3 blurred = (texture2D(uTexture, sampleUV + vec2(tap.x, 0.0)).rgb + texture2D(uTexture, sampleUV - vec2(tap.x, 0.0)).rgb
                        + texture2D(uTexture, sampleUV + vec2(0.0, tap.y)).rgb + texture2D(uTexture, sampleUV - vec2(0.0, tap.y)).rgb) * 0.25;
          rgb += (rgb - blurred) * sharpness;
        }
        const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
        float y = clamp(dot(rgb, luma), 0.0, 1.0);
        float mid = 4.0 * y * (1.0 - y);
        rgb = (rgb - 0.5) * (1.0 + 0.65 * uGrade0.y) + 0.5 + 0.24 * uGrade0.x;
        rgb += 0.19 * uGrade0.w * mid + 0.19 * uGrade1.z * smoothstep(0.42, 0.91, y) + 0.19 * uGrade1.w * (1.0 - smoothstep(0.10, 0.59, y));
        rgb += 0.16 * uGrade2.x * smoothstep(0.66, 1.0, y) + 0.16 * uGrade2.y * (1.0 - smoothstep(0.0, 0.33, y)) + 0.25 * uGrade4.x;
        float sat = max(0.0, (1.0 + uGrade0.z) * (1.0 + uGrade3.w) * (1.0 + uGrade5.y));
        rgb = mix(vec3(dot(rgb, luma)), rgb, sat);
        float angle = (uGrade2.w + uGrade4.w + 0.4 * uGrade5.x) * 3.14159265;
        vec3 axis = vec3(0.57735027);
        rgb = rgb * cos(angle) + cross(axis, rgb) * sin(angle) + axis * dot(axis, rgb) * (1.0 - cos(angle));
        rgb += vec3(0.15, 0.022, -0.15) * uGrade2.z + vec3(0.15, -0.055, -0.075) * uGrade4.y + vec3(-0.035, 0.12, -0.093) * uGrade4.z;
        rgb = mix(rgb, vec3(0.12) + rgb * 0.76, clamp(uGrade3.x, 0.0, 1.0));
        vec2 uv = (sampleUV - 0.5) * 2.0;
        rgb *= 1.0 - 0.72 * clamp(uGrade3.y, 0.0, 1.0) * smoothstep(0.26, 1.35, length(uv));
        float grain = fract(sin(dot(floor(vUV * uSize), vec2(12.9898, 78.233)) + uTime * 21.0) * 43758.5453) - 0.5;
        rgb += grain * 0.22 * clamp(uGrade3.z, 0.0, 1.0);

        float alpha = inputPixel.a;
        if (abs(uv.x) > 1.0) alpha = 0.0;
        if (uMask.x > 0.5) {
          float radius = clamp(uMask.y, 0.10, 1.0);
          float edge = max(2.0 / min(uSize.x, uSize.y), 0.45 * uMask.z);
          float region;
          if (uMask.x < 1.5) region = length(uv * uSize / min(uSize.x, uSize.y)) - radius;
          else if (uMask.x < 2.5) region = length(uv) - radius;
          else if (uMask.x < 3.5) region = max(abs(uv.x), abs(uv.y)) - radius;
          else if (uMask.x < 4.5) region = -uv.x - (radius - 1.0);
          else if (uMask.x < 5.5) region = abs(uv.x) + abs(uv.y) - radius;
          else if (uMask.x < 6.5) region = max(-uv.y - 0.72 * radius, abs(uv.x) * 1.7 + uv.y - radius);
          else {
            vec2 p = vec2(abs(uv.x), uv.y) / radius;
            region = min(length(p - vec2(0.33, 0.25)) - 0.46, max(p.x + abs(p.y + 0.30) - 0.68, p.y - 0.25)) * radius;
          }
          alpha *= 1.0 - smoothstep(-edge, edge, region);
        }
        gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), alpha);
      }
    """
  }
}
