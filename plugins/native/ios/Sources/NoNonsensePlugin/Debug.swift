// Helpers for the cloud tests. None of this exists in a Release build.
#if DEBUG
import Foundation
import Capacitor

extension NoNonsensePlugin {
    /// A test can start from an empty phone.
    func debugResetIfAsked() {
        if ProcessInfo.processInfo.arguments.contains("-nncReset") {
            try? FileManager.default.removeItem(at: stateStore.folder)
        }
    }

    func debugOpenStubPageIfAsked() {
        guard ProcessInfo.processInfo.arguments.contains("-nncStub") else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let bridge = self?.bridge else { return }
            bridge.webView?.load(URLRequest(url: bridge.config.serverURL.appendingPathComponent("stub.html")))
        }
    }

    /// Leaves a result where the test machine can pick it up.
    @objc func debugDump(_ call: CAPPluginCall) {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("nnc-test")
        try? FileManager.default.createDirectory(at: docs, withIntermediateDirectories: true)
        let name = ((call.getString("name") ?? "dump.txt") as NSString).lastPathComponent
        try? Data((call.getString("text") ?? "").utf8).write(to: docs.appendingPathComponent(name))
        call.resolve([:])
    }

    @objc func debugCorruptState(_ call: CAPPluginCall) {
        try? Data("{ broken".utf8).write(to: stateStore.main)
        call.resolve([:])
    }

    @objc func debugStateInfo(_ call: CAPPluginCall) {
        var out: [String: Any] = [:]
        for (key, url) in [("main", stateStore.main), ("previous", stateStore.previous)] {
            let v = try? url.resourceValues(forKeys: [.isExcludedFromBackupKey, .fileProtectionKey])
            out[key] = [
                "exists": FileManager.default.fileExists(atPath: url.path),
                "excludedFromBackup": v?.isExcludedFromBackup ?? false,
                "protection": v?.fileProtection?.rawValue ?? "not reported",
                "inApplicationSupport": url.path.contains("Application Support")
            ] as [String: Any]
        }
        call.resolve(out)
    }
}
#endif
