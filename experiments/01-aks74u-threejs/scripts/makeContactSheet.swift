// Usage: swift scripts/makeContactSheet.swift <workspace> <png_out> <jpg_preview_out> <statsLine>
// Composes a 4560x4120 contact sheet: Photo/Before/After, 1:1 foregrip + 6 zones (ref vs after),
// neutral-gray views, multi-angle/LOD/collision/viewer shots. Images are aspect-fit (never cropped).
import AppKit
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
let ws = args[1]
let pngOut = args[2]
let jpgOut = args[3]
let stats = args.count > 4 ? args[4] : ""

let W = 4560, H = 4120
let M: CGFloat = 64          // outer margin
let G: CGFloat = 26          // gutter
let CAP: CGFloat = 46        // caption band under each frame
let SEC: CGFloat = 58        // section heading band
let contentW = CGFloat(W) - 2 * M

let bg = CGColor(red: 0.067, green: 0.075, blue: 0.090, alpha: 1)
let frameBg = CGColor(red: 0.125, green: 0.137, blue: 0.157, alpha: 1)
let border = CGColor(red: 0.22, green: 0.24, blue: 0.27, alpha: 1)
let fg = NSColor(calibratedWhite: 0.94, alpha: 1)
let muted = NSColor(calibratedWhite: 0.60, alpha: 1)
let accent = NSColor(calibratedRed: 0.55, green: 0.78, blue: 0.98, alpha: 1)

let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.interpolationQuality = .high
let nsctx = NSGraphicsContext(cgContext: ctx, flipped: false)
NSGraphicsContext.current = nsctx

ctx.setFillColor(bg)
ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))

func load(_ p: String) -> CGImage {
  let url = URL(fileURLWithPath: p.hasPrefix("/") ? p : ws + "/" + p) as CFURL
  guard let src = CGImageSourceCreateWithURL(url, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    fatalError("cannot load \(p)")
  }
  return img
}

// top-left coordinate helpers
func flip(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: CGFloat(H) - r.maxY, width: r.width, height: r.height) }

func text(_ s: String, x: CGFloat, y: CGFloat, w: CGFloat, size: CGFloat, weight: NSFont.Weight = .regular,
          color: NSColor = fg, align: NSTextAlignment = .left, mono: Bool = false) {
  let para = NSMutableParagraphStyle(); para.alignment = align; para.lineBreakMode = .byTruncatingTail
  let font = mono ? NSFont.monospacedSystemFont(ofSize: size, weight: weight) : NSFont.systemFont(ofSize: size, weight: weight)
  let a = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color, .paragraphStyle: para])
  let h = size * 1.35
  a.draw(with: flip(CGRect(x: x, y: y, width: w, height: h)), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
}

var placed = 0
func frame(_ path: String, _ r: CGRect, label: String, meta: String = "", radius: CGFloat = 14) {
  let img = load(path)
  let fr = flip(r)
  let clip = CGPath(roundedRect: fr, cornerWidth: radius, cornerHeight: radius, transform: nil)
  ctx.saveGState()
  ctx.addPath(clip); ctx.clip()
  ctx.setFillColor(frameBg); ctx.fill(fr)
  // aspect-fit (contain) so no image content is ever cropped
  let iw = CGFloat(img.width), ih = CGFloat(img.height)
  let s = min(fr.width / iw, fr.height / ih)
  let dw = iw * s, dh = ih * s
  ctx.draw(img, in: CGRect(x: fr.midX - dw / 2, y: fr.midY - dh / 2, width: dw, height: dh))
  ctx.restoreGState()
  ctx.addPath(clip); ctx.setStrokeColor(border); ctx.setLineWidth(2); ctx.strokePath()
  let cy = r.maxY + 9
  text(label, x: r.minX + 2, y: cy, w: r.width * 0.68, size: 25, weight: .semibold)
  if !meta.isEmpty { text(meta, x: r.minX + r.width * 0.5, y: cy + 2, w: r.width * 0.5 - 2, size: 22, color: muted, align: .right) }
  placed += 1
}

func section(_ s: String, y: CGFloat) {
  text(s.uppercased(), x: M, y: y + 12, w: contentW, size: 24, weight: .bold, color: accent)
}

// ---- Header
var y = M
text("AKS-74U Tactical Carbine — Refined Asset & Matched Inspection", x: M, y: y, w: contentW * 0.62, size: 50, weight: .bold)
text(stats, x: M + contentW * 0.45, y: y + 14, w: contentW * 0.55, size: 28, color: muted, align: .right)
y += 96

// ---- Row 1: Photo / Before / After (2000x1721)
section("Photograph vs. matched Before & After (calibrated reference camera)", y: y); y += SEC
let w1 = (contentW - 2 * G) / 3
let h1 = (w1 * 1721 / 2000).rounded()
frame("reference.jpg", CGRect(x: M, y: y, width: w1, height: h1), label: "Primary Photograph", meta: "Visual authority")
frame("renders/baseline/before_reference.jpg", CGRect(x: M + w1 + G, y: y, width: w1, height: h1), label: "Before · v1 Baseline", meta: "36,616 tris")
frame("renders/after_final/after_reference.jpg", CGRect(x: M + 2 * (w1 + G), y: y, width: w1, height: h1), label: "After · Refined Asset", meta: "43,945 tris")
y += h1 + CAP + 20

// ---- Row 2: 1:1 Foregrip + 6 zones, ref (top) vs after PBR (bottom)
section("1:1 closeups · reference crop (top) vs. refined PBR render (bottom), identical pixels", y: y); y += SEC
let cols: [(String, String, String)] = [
  ("Foregrip RK", "renders/fg_ref_zoom.jpg", "renders/fg_after_zoom.jpg"),
  ("A · Stock", ".audit/A_stock_ref.jpg", ".audit/A_stock_pbr.jpg"),
  ("B · Receiver & Grip", ".audit/B_recv_grip_ref.jpg", ".audit/B_recv_grip_pbr.jpg"),
  ("C · EOTech & Mount", ".audit/C_optic_ref.jpg", ".audit/C_optic_pbr.jpg"),
  ("D · Magazine", ".audit/D_mag_ref.jpg", ".audit/D_mag_pbr.jpg"),
  ("E · Handguard & Perst-4", ".audit/E_hg_perst_ref.jpg", ".audit/E_hg_perst_pbr.jpg"),
  ("F · Gas Block & Can", ".audit/F_front_supp_ref.jpg", ".audit/F_front_supp_pbr.jpg"),
]
let G2: CGFloat = 20
let w2 = ((contentW - CGFloat(cols.count - 1) * G2) / CGFloat(cols.count)).rounded(.down)
let h2: CGFloat = 606
for (i, c) in cols.enumerated() {
  let x = M + CGFloat(i) * (w2 + G2)
  frame(c.1, CGRect(x: x, y: y, width: w2, height: h2), label: c.0, meta: "Ref")
  frame(c.2, CGRect(x: x, y: y + h2 + CAP + 8, width: w2, height: h2), label: c.0, meta: "After")
}
y += 2 * (h2 + CAP) + 8 + 20

// ---- Row 3: Neutral gray
section("Neutral-gray geometry (pass 3 clay)", y: y); y += SEC
let gray: [(String, String)] = [
  ("renders/after_gray/gray_quarter.jpg", "3/4 Assembly"),
  ("renders/after_gray/gray_left.jpg", "Left Side (−Z)"),
  ("renders/after_gray/gray_grip_oblique.jpg", "Grip · Oblique"),
  ("renders/after_gray/gray_handguard_oblique.jpg", "Handguard · Oblique"),
  ("renders/after_gray/gray_stock.jpg", "Stock"),
  ("renders/after_gray/gray_optic.jpg", "Optic"),
]
let n3 = CGFloat(gray.count)
let w3 = ((contentW - (n3 - 1) * G) / n3).rounded(.down)
// remaining height split between row 3 and row 4
let remaining = CGFloat(H) - M - y - (CAP + 20) - SEC - CAP
let n4: CGFloat = 8
let w4 = ((contentW - (n4 - 1) * G2) / n4).rounded(.down)
let h4 = (w4 * 5 / 7).rounded()
let h3 = min((w3 * 5 / 7).rounded(), remaining - h4)
for (i, g) in gray.enumerated() {
  frame(g.0, CGRect(x: M + CGFloat(i) * (w3 + G), y: y, width: w3, height: h3), label: g.1, meta: "Clay")
}
y += h3 + CAP + 20

// ---- Row 4: Multi-angle / lighting / LOD / collision / viewer
section("Multi-angle, lighting, hierarchy, LOD, collision & viewer", y: y); y += SEC
let finals: [(String, String, String)] = [
  ("renders/after_final/final_quarter_studio.jpg", "3/4 · Studio", "Soft IBL"),
  ("renders/after_final/final_quarter_game.jpg", "3/4 · Game Light", "Sun + Hemi"),
  ("renders/after_final/final_left.jpg", "Left (−Z)", "Elevation"),
  ("renders/after_final/final_top.jpg", "Top", "Plan"),
  ("renders/after_final/final_fps.jpg", "First-Person", "Right-handed"),
  ("renders/after_final/final_exploded.jpg", "Exploded 11-Part", "Modular"),
  ("renders/after_final/final_lod1.jpg", "LOD 1", "26,815 tris"),
  ("renders/after_final/final_viewer_ui.jpg", "Inspection Viewer", "Live UI"),
]
for (i, f) in finals.enumerated() {
  frame(f.0, CGRect(x: M + CGFloat(i) * (w4 + G2), y: y, width: w4, height: h4), label: f.1, meta: f.2)
}
y += h4 + CAP
print("layout bottom y=\(Int(y)) of \(H) (margin \(Int(M))); frames placed=\(placed); h3=\(Int(h3)) h4=\(Int(h4)) w2=\(Int(w2))")
precondition(y <= CGFloat(H) - M + 1, "layout overflows sheet")

NSGraphicsContext.current = nil
let out = ctx.makeImage()!
func save(_ img: CGImage, _ p: String, _ type: UTType, _ props: [CFString: Any] = [:]) {
  let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: p) as CFURL, type.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dst, img, props as CFDictionary)
  if !CGImageDestinationFinalize(dst) { fatalError("write failed \(p)") }
}
save(out, pngOut, .png)
save(out, jpgOut, .jpeg, [kCGImageDestinationLossyCompressionQuality: 0.88])
print("wrote \(pngOut) and \(jpgOut) at \(W)x\(H)")
