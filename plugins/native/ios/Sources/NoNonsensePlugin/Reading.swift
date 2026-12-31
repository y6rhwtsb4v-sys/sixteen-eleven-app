import Foundation
import Capacitor
import Vision
import ImageIO

/// Apple's text, barcode and subject recognition, all on the phone.
enum Reading {
    static func load(_ url: URL) -> CGImage? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(src, 0, nil)
    }

    // Vision counts from the bottom left in 0...1; the page counts pixels from the top left
    private static func rect(_ r: CGRect, _ w: Double, _ h: Double) -> [Double] {
        [r.minX * w, (1 - r.maxY) * h, r.width * w, r.height * h].map { ($0 * 10).rounded() / 10 }
    }

    /// The same JSON as tools/vision-dump.swift writes.
    static func text(_ img: CGImage) throws -> [String: Any] {
        let w = Double(img.width), h = Double(img.height)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.recognitionLanguages = ["en-US"]
        request.minimumTextHeight = 0
        let start = Date()
        try VNImageRequestHandler(cgImage: img, options: [:]).perform([request])
        let ms = (Date().timeIntervalSince(start) * 1000).rounded()
        var lines: [[String: Any]] = []
        for observation in request.results ?? [] {
            let candidates = observation.topCandidates(3)
            guard let top = candidates.first else { continue }
            var words: [[String: Any]] = []
            let s = top.string
            var i = s.startIndex
            while i < s.endIndex {
                while i < s.endIndex, s[i].isWhitespace { i = s.index(after: i) }
                var j = i
                while j < s.endIndex, !s[j].isWhitespace { j = s.index(after: j) }
                if i < j {
                    var entry: [String: Any] = ["t": String(s[i..<j])]
                    if let box = try? top.boundingBox(for: i..<j) { entry["b"] = rect(box.boundingBox, w, h) }
                    words.append(entry)
                }
                i = j
            }
            lines.append([
                "t": s,
                "c": (Double(top.confidence) * 1000).rounded() / 1000,
                "b": rect(observation.boundingBox, w, h),
                "alt": candidates.dropFirst().map { $0.string },
                "w": words
            ])
        }
        return ["w": img.width, "h": img.height, "ms": ms, "lines": lines]
    }

    static func barcodes(_ img: CGImage) throws -> [String: Any] {
        let request = VNDetectBarcodesRequest()
        request.symbologies = [.ean13, .ean8, .upce, .itf14]
        #if targetEnvironment(simulator)
        // The newer detectors find nothing in the simulator. A real iPhone uses the default.
        request.revision = VNDetectBarcodesRequestRevision1
        #endif
        try VNImageRequestHandler(cgImage: img, options: [:]).perform([request])
        var seen = Set<String>()
        var codes: [[String: Any]] = []
        for found in request.results ?? [] {
            guard let value = found.payloadStringValue, !seen.contains(value) else { continue }
            seen.insert(value)
            codes.append(["v": value, "s": found.symbology.rawValue])
        }
        return ["codes": codes]
    }

    static func labels(_ img: CGImage) throws -> [String: Any] {
        let request = VNClassifyImageRequest()
        #if targetEnvironment(simulator)
        request.usesCPUOnly = true // the simulator has no neural engine
        #endif
        try VNImageRequestHandler(cgImage: img, options: [:]).perform([request])
        let top = (request.results ?? []).sorted { $0.confidence > $1.confidence }.prefix(12)
        return ["labels": top.map { ["id": $0.identifier, "c": (Double($0.confidence) * 1000).rounded() / 1000] as [String: Any] }]
    }
}

extension NoNonsensePlugin {
    @objc func readText(_ call: CAPPluginCall) { read(call, Reading.text) }
    @objc func readBarcodes(_ call: CAPPluginCall) { read(call, Reading.barcodes) }
    @objc func classify(_ call: CAPPluginCall) { read(call, Reading.labels) }

    private func read(_ call: CAPPluginCall, _ work: @escaping (CGImage) throws -> [String: Any]) {
        guard let path = call.getString("path") else { return call.reject("path is needed") }
        DispatchQueue.global(qos: .userInitiated).async {
            guard let image = Reading.load(self.fileURL(path)) else { return call.reject("Could not open that picture") }
            do {
                call.resolve(try work(image))
            } catch {
                call.reject("Could not read that picture", nil, error)
            }
        }
    }

    private func fileURL(_ path: String) -> URL {
        #if DEBUG
        // tests read pictures that travel inside the app's web folder
        if path.hasPrefix("bundle:") {
            return Bundle.main.bundleURL.appendingPathComponent("public").appendingPathComponent(String(path.dropFirst(7)))
        }
        #endif
        if path.hasPrefix("file://"), let url = URL(string: path) { return url }
        return URL(fileURLWithPath: path)
    }
}
