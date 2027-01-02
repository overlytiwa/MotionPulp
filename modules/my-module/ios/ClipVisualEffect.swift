import AVFoundation
import CoreImage
import ExpoModulesCore

struct ClipMask: Record {
  @Field var shape: Int = 0
  @Field var size: Double = 1
  @Field var feather: Double = 0
}

struct VisualSettings: Record {
  @Field var grade: [Double] = []
  @Field var mask: ClipMask? = nil
  @Field var blur: Double = 0
  @Field var warp: Double = 0

  var vectors: [CIVector] {
    (0..<6).map { group in
      let values = (0..<4).map { component -> CGFloat in
        let index = group * 4 + component
        return grade.indices.contains(index) ? CGFloat(max(-1, min(grade[index], 1))) : 0
      }
      return CIVector(x: values[0], y: values[1], z: values[2], w: values[3])
    }
  }
}

enum ClipVisualEffect {
  // Matching grade indices and mask geometry on Media3 and Core Image keep the preview and export controls consistent.
  private static let kernel = CIKernel(source: """
    kernel vec4 clipEffect(sampler inputImage, vec2 origin, vec2 size, vec4 g0, vec4 g1, vec4 g2, vec4 g3, vec4 g4, vec4 g5, vec3 mask, float time, float shear) {
      vec2 xy = destCoord();
      xy.x += shear * (xy.y - origin.y - 0.5 * size.y);
      vec2 uv = ((xy - origin) / size - vec2(0.5)) * 2.0;
      vec4 pixel = unpremultiply(sample(inputImage, samplerTransform(inputImage, xy)));
      vec3 rgb = pixel.rgb;
      float sharpness = g1.x * 0.40 + g1.y * 0.19;
      if (abs(sharpness) > 0.0001) {
        float tap = mix(1.0, 3.0, abs(g1.y));
        vec3 blur = (unpremultiply(sample(inputImage, samplerTransform(inputImage, xy + vec2(tap, 0.0)))).rgb
                   + unpremultiply(sample(inputImage, samplerTransform(inputImage, xy - vec2(tap, 0.0)))).rgb
                   + unpremultiply(sample(inputImage, samplerTransform(inputImage, xy + vec2(0.0, tap)))).rgb
                   + unpremultiply(sample(inputImage, samplerTransform(inputImage, xy - vec2(0.0, tap)))).rgb) * 0.25;
        rgb += (rgb - blur) * sharpness;
      }
      vec3 luma = vec3(0.2126, 0.7152, 0.0722);
      float y = clamp(dot(rgb, luma), 0.0, 1.0);
      float mid = 4.0 * y * (1.0 - y);
      rgb = (rgb - vec3(0.5)) * (1.0 + 0.65 * g0.y) + vec3(0.5 + 0.24 * g0.x);
      rgb += vec3(0.19 * g0.w * mid + 0.19 * g1.z * smoothstep(0.42, 0.91, y) + 0.19 * g1.w * (1.0 - smoothstep(0.10, 0.59, y)));
      rgb += vec3(0.16 * g2.x * smoothstep(0.66, 1.0, y) + 0.16 * g2.y * (1.0 - smoothstep(0.0, 0.33, y)) + 0.25 * g4.x);
      float sat = max(0.0, (1.0 + g0.z) * (1.0 + g3.w) * (1.0 + g5.y));
      rgb = mix(vec3(dot(rgb, luma)), rgb, sat);
      float angle = (g2.w + g4.w + 0.4 * g5.x) * 3.14159265;
      vec3 axis = vec3(0.57735027);
      rgb = rgb * cos(angle) + cross(axis, rgb) * sin(angle) + axis * dot(axis, rgb) * (1.0 - cos(angle));
      rgb += vec3(0.15, 0.022, -0.15) * g2.z + vec3(0.15, -0.055, -0.075) * g4.y + vec3(-0.035, 0.12, -0.093) * g4.z;
      rgb = mix(rgb, vec3(0.12) + rgb * 0.76, clamp(g3.x, 0.0, 1.0));
      rgb *= 1.0 - 0.72 * clamp(g3.y, 0.0, 1.0) * smoothstep(0.26, 1.35, length(uv));
      float grain = fract(sin(dot(floor(xy - origin), vec2(12.9898, 78.233)) + time * 21.0) * 43758.5453) - 0.5;
      rgb += vec3(grain * 0.22 * clamp(g3.z, 0.0, 1.0));
      float alpha = pixel.a;
      if (abs(uv.x) > 1.0) alpha = 0.0;
      if (mask.x > 0.5) {
        float radius = clamp(mask.y, 0.10, 1.0);
        float edge = max(2.0 / min(size.x, size.y), 0.45 * mask.z);
        float region;
        if (mask.x < 1.5) region = length(uv * size / min(size.x, size.y)) - radius;
        else if (mask.x < 2.5) region = length(uv) - radius;
        else if (mask.x < 3.5) region = max(abs(uv.x), abs(uv.y)) - radius;
        else if (mask.x < 4.5) region = -uv.x - (radius - 1.0);
        else if (mask.x < 5.5) region = abs(uv.x) + abs(uv.y) - radius;
        else if (mask.x < 6.5) region = max(-uv.y - 0.72 * radius, abs(uv.x) * 1.7 + uv.y - radius);
        else {
          vec2 p = vec2(abs(uv.x), uv.y) / radius;
          region = min(length(p - vec2(0.33, 0.25)) - 0.46, max(p.x + abs(p.y + 0.30) - 0.68, p.y - 0.25)) * radius;
        }
        alpha *= 1.0 - smoothstep(-edge, edge, region);
      }
      return premultiply(vec4(clamp(rgb, 0.0, 1.0), alpha));
    }
    """)

  static func apply(_ image: CIImage, settings: VisualSettings?, time: Double) -> CIImage? {
    guard let settings else { return image }
    let extent = image.extent
    let base = settings.blur > 0
      ? image.clampedToExtent().applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: min(extent.width, extent.height) * 0.04 * settings.blur]).cropped(to: extent)
      : image
    if settings.grade.isEmpty && settings.mask == nil && settings.warp == 0 { return base }
    guard let kernel else { return nil }
    let mask = CIVector(x: CGFloat(settings.mask?.shape ?? 0), y: settings.mask?.size ?? 1, z: settings.mask?.feather ?? 0)
    let shear = tan(settings.warp * .pi / 180)
    let arguments: [Any] = [base.clampedToExtent(), CIVector(x: extent.minX, y: extent.minY), CIVector(x: extent.width, y: extent.height)]
      + settings.vectors.map { $0 as Any } + [mask, time.truncatingRemainder(dividingBy: 60), shear]
    return kernel.apply(extent: extent, roiCallback: { _, rect in rect.insetBy(dx: -3 - abs(shear) * extent.height / 2, dy: -3) }, arguments: arguments)
  }

  static func upright(_ image: CIImage, transform: CGAffineTransform) -> CIImage {
    let extent = image.extent
    let display = extent.applying(transform).standardized
    let flipInput = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: extent.height)
    let normalize = CGAffineTransform(translationX: -display.minX, y: -display.minY)
    let flipOutput = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: display.height)
    return image.transformed(by: flipInput.concatenating(transform).concatenating(normalize).concatenating(flipOutput))
  }
}
