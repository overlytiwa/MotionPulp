import CoreText
import ExpoModulesCore
import UIKit

struct TextArtwork: Record {
  @Field var text = ""
  @Field var fontUri = ""
  @Field var fontSize: Double = 27
  @Field var color = "#FFFFFF"
  @Field var strokeColor = "#000000"
  @Field var strokeWidth: Double = 0
  @Field var letterSpacing: Double = 0
  @Field var lineHeightRatio: Double = 1.1
  @Field var shadowColor = "#000000"
  @Field var shadowRadius: Double = 4

  static func uiColor(_ value: String) -> UIColor {
    let hex = value.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    guard hex.count == 6 || hex.count == 8, let number = UInt32(hex, radix: 16) else { return .white }
    let rgb = hex.count == 8 ? number >> 8 : number
    let alpha = hex.count == 8 ? CGFloat(number & 255) / 255 : 1
    return UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: alpha)
  }

  func attributed(_ scale: CGFloat) -> NSAttributedString {
    let size = max(1, fontSize * scale)
    var font = UIFont.systemFont(ofSize: size, weight: .bold)
    if let url = URL(string: fontUri), url.isFileURL,
       let provider = CGDataProvider(url: url as CFURL), let cg = CGFont(provider), let name = cg.postScriptName as String? {
      if UIFont(name: name, size: size) == nil { CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) }
      if let loaded = UIFont(name: name, size: size) { font = loaded }
    }
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    paragraph.lineBreakMode = .byWordWrapping
    paragraph.lineHeightMultiple = lineHeightRatio
    let shadow = NSShadow()
    if shadowRadius > 0 {
      shadow.shadowColor = Self.uiColor(shadowColor)
      shadow.shadowBlurRadius = shadowRadius * scale
      shadow.shadowOffset = .zero
    }
    return NSAttributedString(string: text, attributes: [
      .font: font, .foregroundColor: Self.uiColor(color), .paragraphStyle: paragraph,
      .kern: letterSpacing * scale, .shadow: shadow, .strokeColor: Self.uiColor(strokeColor),
      .strokeWidth: strokeWidth > 0 ? -strokeWidth * scale * 100 / size : 0,
    ])
  }

  static func bounds(of attributed: NSAttributedString, in size: CGSize) -> CGRect {
    let metric = attributed.boundingRect(with: CGSize(width: size.width, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
    return CGRect(x: 0, y: (size.height - min(size.height, ceil(metric.height))) / 2,
                  width: size.width, height: min(size.height, ceil(metric.height)))
  }

  func image(size: CGSize, scale: CGFloat) -> CGImage? {
    let run = attributed(scale)
    let rect = Self.bounds(of: run, in: size)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      run.draw(with: rect, options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
    }.cgImage
  }
}

final class TextArtworkView: ExpoView {
  var artwork = TextArtwork()
  var canvasScale = 1.0
  let onGlyphBounds = EventDispatcher()
  private let label = UILabel()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    label.numberOfLines = 0
    label.lineBreakMode = .byWordWrapping
    label.textAlignment = .center
    addSubview(label)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    label.frame = bounds
    guard bounds.width > 0, let text = label.attributedText else { return }
    let glyphs = text.boundingRect(with: CGSize(width: bounds.width, height: .greatestFiniteMagnitude),
                                  options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
    onGlyphBounds(["width": min(bounds.width, ceil(glyphs.width)), "height": min(bounds.height, ceil(glyphs.height))])
  }

  func synchronize() {
    label.attributedText = artwork.attributed(canvasScale)
    setNeedsLayout()
  }
}
