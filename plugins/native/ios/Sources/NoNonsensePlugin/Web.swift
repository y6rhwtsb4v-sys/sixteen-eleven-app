import Foundation
import Capacitor

/// The only way out to the internet: Open Food Facts, over HTTPS, without cookies.
final class JsonFetcher: NSObject, URLSessionTaskDelegate {
    static let timeout: TimeInterval = 12

    static func allowed(_ url: URL) -> Bool {
        guard url.user == nil, url.password == nil, let host = url.host?.lowercased() else { return false }
        #if DEBUG
        // tests only: a server on the Mac itself stands in for slow and odd replies
        if ProcessInfo.processInfo.arguments.contains("-nncLocalJson"), url.scheme == "http", host == "127.0.0.1" { return true }
        #endif
        guard url.scheme?.lowercased() == "https", url.port == nil || url.port == 443 else { return false }
        return host == "openfoodfacts.org" || host.hasSuffix(".openfoodfacts.org")
    }

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = Self.timeout
        config.timeoutIntervalForResource = Self.timeout
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    // a reply may not send us anywhere else
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        if let url = request.url, Self.allowed(url) { completionHandler(request) } else { completionHandler(nil) }
    }

    func get(_ url: URL, _ done: @escaping (Int?, Any?, Error?) -> Void) {
        var request = URLRequest(url: url)
        request.setValue("\(AppInfo.agentName)/\(AppInfo.version) (official@tyrellpowe.com)", forHTTPHeaderField: "User-Agent")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        session.dataTask(with: request) { data, response, error in
            guard let http = response as? HTTPURLResponse, error == nil else { return done(nil, nil, error) }
            let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0, options: [.fragmentsAllowed]) }
            done(http.statusCode, json, nil)
        }.resume()
    }
}

extension NoNonsensePlugin {
    @objc func getJson(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), JsonFetcher.allowed(url) else {
            return call.reject("Only Open Food Facts addresses are allowed", "NOT_ALLOWED")
        }
        web.get(url) { status, json, error in
            guard let status = status else {
                let code = (error as? URLError)?.code == .timedOut ? "TIMEOUT" : "OFFLINE"
                return call.reject("No answer", code, error)
            }
            call.resolve(["status": status, "json": json ?? NSNull()])
        }
    }
}
