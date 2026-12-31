import Foundation
import UIKit
import Capacitor
import PhotosUI
import ImageIO
import UniformTypeIdentifiers

/// Our own folder inside the app's temporary folder.
enum TempFiles {
    static var folder: URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("nnc", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func imageURL(_ ext: String) -> URL {
        folder.appendingPathComponent(UUID().uuidString + "." + ext)
    }

    static func shareURL(name: String) throws -> URL {
        var safe = (name as NSString).lastPathComponent
        if safe.isEmpty || safe.hasPrefix(".") { safe = "export.txt" }
        let dir = folder.appendingPathComponent("share", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(safe)
    }

    /// Pictures older than a day are not needed any more.
    static func removeOld() {
        let fm = FileManager.default
        let limit = Date().addingTimeInterval(-24 * 60 * 60)
        guard let walker = fm.enumerator(at: folder, includingPropertiesForKeys: [.contentModificationDateKey, .isDirectoryKey]) else { return }
        for case let url as URL in walker {
            let v = try? url.resourceValues(forKeys: [.contentModificationDateKey, .isDirectoryKey])
            if v?.isDirectory == false, let date = v?.contentModificationDate, date < limit {
                try? fm.removeItem(at: url)
            }
        }
    }
}

enum Pictures {
    static let longSide = 3000

    /// Upright, at most 3,000 px on the long side, PNG or JPEG 0.95, in our temp folder.
    static func normalise(_ source: CGImageSource, png: Bool) -> [String: Any]? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: longSide,
            kCGImageSourceShouldCacheImmediately: true
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let url = TempFiles.imageURL(png ? "png" : "jpg")
        let type = (png ? UTType.png : UTType.jpeg).identifier as CFString
        guard let out = CGImageDestinationCreateWithURL(url as CFURL, type, 1, nil) else { return nil }
        let properties: [CFString: Any] = png ? [:] : [kCGImageDestinationLossyCompressionQuality: 0.95]
        CGImageDestinationAddImage(out, image, properties as CFDictionary)
        guard CGImageDestinationFinalize(out) else { return nil }
        return ["path": url.path, "w": image.width, "h": image.height]
    }
}

/// The system photo picker. It runs outside the app, so no photo permission is asked.
final class PhotoPick: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    private let screenshots: Bool
    private var finish: (([String: Any]?, String?) -> Void)?

    init(screenshots: Bool, finish: @escaping ([String: Any]?, String?) -> Void) {
        self.screenshots = screenshots
        self.finish = finish
    }

    func present(from host: UIViewController) {
        var config = PHPickerConfiguration()
        config.filter = screenshots ? .screenshots : .images
        config.selectionLimit = 1
        config.preferredAssetRepresentationMode = .current
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        picker.presentationController?.delegate = self
        host.present(picker, animated: true)
    }

    private func done(_ result: [String: Any]?, _ error: String?) {
        DispatchQueue.main.async {
            let f = self.finish
            self.finish = nil
            f?(result, error)
        }
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        done(["cancelled": true], nil)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider else { return done(["cancelled": true], nil) }
        let wantPNG = screenshots
        provider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, _ in
            // the file is only there until this block returns
            guard let url = url, let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
                return self.done(nil, "Could not open that picture")
            }
            let type = CGImageSourceGetType(source) as String?
            let png = wantPNG || type == UTType.png.identifier
            if let result = Pictures.normalise(source, png: png) {
                self.done(result, nil)
            } else {
                self.done(nil, "Could not open that picture")
            }
        }
    }
}

extension NoNonsensePlugin {
    @objc func pickImage(_ call: CAPPluginCall) {
        let screenshots = call.getBool("screenshots") ?? false
        DispatchQueue.main.async {
            guard let host = self.freeViewController() else { return call.reject("Something else is open") }
            let pick = PhotoPick(screenshots: screenshots) { result, error in
                self.presented = nil
                if let result = result { call.resolve(result) } else { call.reject(error ?? "Could not open that picture") }
            }
            self.presented = pick
            pick.present(from: host)
        }
    }
}
