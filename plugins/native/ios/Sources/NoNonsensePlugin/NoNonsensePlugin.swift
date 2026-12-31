import Foundation
import UIKit
import Capacitor

@objc(NoNonsensePlugin)
public class NoNonsensePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NoNonsensePlugin"
    public let jsName = "NoNonsense"

    public var pluginMethods: [CAPPluginMethod] {
        var names = [
            "loadState", "saveState",
            "pickImage", "takePhoto", "scan",
            "readText", "readBarcodes", "classify",
            "getJson",
            "healthAvailable", "healthRequest", "healthDay", "healthWeights",
            "shareFile", "haptic", "info",
            "tips", "tip"
        ]
        #if DEBUG
        names += ["debugDump", "debugCorruptState", "debugStateInfo"]
        #endif
        return names.map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    }

    let stateStore = StateStore()
    let health = HealthReader()
    let web = JsonFetcher()
    /// Whatever is currently on screen for us (picker or camera), kept alive until it answers.
    var presented: AnyObject?
    /// Hears about tips that finish outside a tap, such as an approved Ask to Buy.
    private var tipUpdates: Task<Void, Never>?

    override public func load() {
        TempFiles.removeOld()
        tipUpdates = listenForTips()
        #if DEBUG
        debugResetIfAsked()
        debugOpenStubPageIfAsked()
        #endif
    }

    deinit { tipUpdates?.cancel() }

    // MARK: - share, haptic, info

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let text = call.getString("text") else {
            return call.reject("name and text are needed")
        }
        let url: URL
        do {
            url = try TempFiles.shareURL(name: name)
            try Data(text.utf8).write(to: url, options: .atomic)
        } catch {
            return call.reject("Could not make the file")
        }
        DispatchQueue.main.async {
            guard let host = self.freeViewController() else { return call.reject("Something else is open") }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = host.view
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                call.resolve(["done": completed])
            }
            host.present(sheet, animated: true)
        }
    }

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "light"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            call.resolve([:])
        }
    }

    @objc func info(_ call: CAPPluginCall) {
        var args: [String] = []
        #if DEBUG
        args = Array(ProcessInfo.processInfo.arguments.dropFirst())
        #endif
        call.resolve(["version": AppInfo.version, "build": AppInfo.build, "args": args])
    }

    /// The app's own view controller, or nil if something is already presented over it.
    func freeViewController() -> UIViewController? {
        guard let host = bridge?.viewController, host.presentedViewController == nil else { return nil }
        return host
    }
}

enum AppInfo {
    /// The app's visible name without spaces, for the User-Agent. Set once, at build time.
    static var agentName: String {
        let name = Bundle.main.infoDictionary?["NNCAppName"] as? String ?? "App"
        return String(name.unicodeScalars.filter { $0.isASCII && CharacterSet.alphanumerics.contains($0) })
    }
    static var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0" }
    static var build: String { Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "0" }
}
