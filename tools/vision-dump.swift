// Runs Apple's on-device text recognition over every image in a folder and
// writes what it saw as JSON, so the reader's logic can be tested without a Mac.
import Foundation
import Vision
import ImageIO
import CoreGraphics

let args = CommandLine.arguments
let root = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[2])
let fm = FileManager.default

func load(_ url: URL) -> CGImage? {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(src, 0, nil)
}

func rect(_ r: CGRect, _ w: Double, _ h: Double) -> [Double] {
    // Vision counts from the bottom left in 0...1; the page counts pixels from the top left
    let v = [r.minX * w, (1 - r.maxY) * h, r.width * w, r.height * h]
    return v.map { ($0 * 10).rounded() / 10 }
}

func recognise(_ img: CGImage, correct: Bool) throws -> ([[String: Any]], Double) {
    let w = Double(img.width), h = Double(img.height)
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = correct
    req.recognitionLanguages = ["en-US"]
    req.minimumTextHeight = 0
    let t0 = Date()
    try VNImageRequestHandler(cgImage: img, options: [:]).perform([req])
    let ms = Date().timeIntervalSince(t0) * 1000
    var lines: [[String: Any]] = []
    for o in req.results ?? [] {
        let cands = o.topCandidates(3)
        guard let top = cands.first else { continue }
        var words: [[String: Any]] = []
        let s = top.string
        var i = s.startIndex
        while i < s.endIndex {
            while i < s.endIndex, s[i].isWhitespace { i = s.index(after: i) }
            var j = i
            while j < s.endIndex, !s[j].isWhitespace { j = s.index(after: j) }
            if i < j {
                var entry: [String: Any] = ["t": String(s[i..<j])]
                if let b = try? top.boundingBox(for: i..<j) { entry["b"] = rect(b.boundingBox, w, h) }
                words.append(entry)
            }
            i = j
        }
        lines.append([
            "t": s,
            "c": (Double(top.confidence) * 1000).rounded() / 1000,
            "b": rect(o.boundingBox, w, h),
            "alt": cands.dropFirst().map { $0.string },
            "w": words
        ])
    }
    return (lines, ms.rounded())
}

var times: [Double] = []
var count = 0
let en = fm.enumerator(at: root, includingPropertiesForKeys: nil)!
for case let u as URL in en where ["png", "jpg", "jpeg"].contains(u.pathExtension.lowercased()) {
    guard let img = load(u) else { print("could not open", u.lastPathComponent); continue }
    do {
        let (plain, ms) = try recognise(img, correct: false)
        var codes: [[String: Any]] = []
        if u.path.contains("barcodes") {
            let b = VNDetectBarcodesRequest()
            try VNImageRequestHandler(cgImage: img, options: [:]).perform([b])
            codes = (b.results ?? []).map { ["v": $0.payloadStringValue ?? "", "s": $0.symbology.rawValue] }
        }
        times.append(ms)
        let rel = u.path.replacingOccurrences(of: root.path + "/", with: "")
        let dst = outDir.appendingPathComponent(rel + ".json")
        try fm.createDirectory(at: dst.deletingLastPathComponent(), withIntermediateDirectories: true)
        let obj: [String: Any] = ["w": img.width, "h": img.height, "ms": ms, "lines": plain, "codes": codes]
        try JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]).write(to: dst)
        count += 1
    } catch { print("failed", u.lastPathComponent, error) }
}
times.sort()
print("images:", count, " median ms:", times.isEmpty ? 0 : times[times.count / 2], " slowest ms:", times.last ?? 0)
