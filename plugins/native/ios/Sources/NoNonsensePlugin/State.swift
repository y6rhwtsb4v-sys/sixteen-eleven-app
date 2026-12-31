import Foundation
import Capacitor

/// The log: one JSON file in Application Support (part of the phone's backup), with the previous good copy beside it.
final class StateStore {
    private let queue = DispatchQueue(label: "nnc.state")
    private let fm = FileManager.default

    var folder: URL {
        let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("NoNonsense", isDirectory: true)
    }
    var main: URL { folder.appendingPathComponent("state.json") }
    var previous: URL { folder.appendingPathComponent("state.previous.json") }

    private func good(_ url: URL) -> String? {
        guard let data = try? Data(contentsOf: url),
              (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func write(_ data: Data, to url: URL) throws {
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    func load() throws -> (json: String?, recovered: Bool) {
        try queue.sync {
            if let json = good(main) { return (json, false) }
            // a file that is there but cannot be read (phone still locked) must not look like "no log"
            if fm.fileExists(atPath: main.path) { _ = try Data(contentsOf: main) }
            if let json = good(previous) { return (json, true) }
            if fm.fileExists(atPath: previous.path) { _ = try Data(contentsOf: previous) }
            // nothing readable: keep whatever is there aside, so the next save does not destroy it
            if fm.fileExists(atPath: main.path) {
                let aside = folder.appendingPathComponent("state.unreadable-\(Int(Date().timeIntervalSince1970)).json")
                try fm.moveItem(at: main, to: aside)
            }
            return (nil, false)
        }
    }

    func save(_ json: String) throws {
        let data = Data(json.utf8)
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else {
            throw NSError(domain: "nnc", code: 1, userInfo: [NSLocalizedDescriptionKey: "not a JSON object"])
        }
        try queue.sync {
            try fm.createDirectory(at: folder, withIntermediateDirectories: true)
            if let old = good(main) { try write(Data(old.utf8), to: previous) }
            try write(data, to: main)
        }
    }
}

extension NoNonsensePlugin {
    @objc func loadState(_ call: CAPPluginCall) {
        do {
            let r = try stateStore.load()
            call.resolve(["json": r.json.map { $0 as Any } ?? NSNull(), "recovered": r.recovered])
        } catch {
            call.reject("Could not open the saved log", nil, error)
        }
    }

    @objc func saveState(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("json is needed") }
        do {
            try stateStore.save(json)
            call.resolve([:])
        } catch {
            call.reject("Could not save", nil, error)
        }
    }
}
