// Apple's on-device picture classifier over a folder of food pictures. Keeps names and scores only.
import Foundation
import ImageIO
import Vision

let request = VNClassifyImageRequest()
try (try request.supportedIdentifiers()).joined(separator: "\n").write(toFile: "out/identifiers.txt", atomically: true, encoding: .utf8)

var rows: [[String: Any]] = []
let root = URL(fileURLWithPath: "pics")
for cls in try FileManager.default.contentsOfDirectory(atPath: root.path).sorted() {
    let dir = root.appendingPathComponent(cls)
    for (i, name) in try FileManager.default.contentsOfDirectory(atPath: dir.path).sorted().enumerated() {
        let url = dir.appendingPathComponent(name)
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { continue }
        let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any]
        let turn = CGImagePropertyOrientation(rawValue: (props?[kCGImagePropertyOrientation] as? UInt32) ?? 1) ?? .up
        guard let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { continue }
        let r = VNClassifyImageRequest()
        try VNImageRequestHandler(cgImage: img, orientation: turn, options: [:]).perform([r])
        let top = (r.results ?? []).sorted { $0.confidence > $1.confidence }.prefix(12)
        rows.append(["cls": cls, "n": i, "labels": top.map { ["id": $0.identifier, "c": (Double($0.confidence) * 1000).rounded() / 1000] as [String: Any] }])
    }
}
try JSONSerialization.data(withJSONObject: rows).write(to: URL(fileURLWithPath: "out/results.json"))
print("pictures:", rows.count)
