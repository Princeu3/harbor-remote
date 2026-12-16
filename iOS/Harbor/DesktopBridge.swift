import Network
import UIKit
import WebKit

/// The native transport is restricted to user-selected Tailscale IPv4 addresses and the bundled page.
@MainActor
final class DesktopBridge: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    var setImmersive: ((Bool) -> Void)?
    private let library = MacLibrary()
    private static let port: NWEndpoint.Port = 5900
    private static let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")
    private weak var web: WKWebView?
    private var socket: NWConnection?
    private var channelID: String?
    private var timeout: Task<Void, Never>?
    private var pendingBytes = 0
    private var suspended = false

    func install(in web: WKWebView) {
        self.web = web
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(foreground), name: UIApplication.willEnterForegroundNotification, object: nil)
        load()
    }

    func uninstall() {
        NotificationCenter.default.removeObserver(self)
        stop()
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "harbor")
        web?.navigationDelegate = nil
        web = nil
    }

    private func load() {
        guard !suspended, let index = Self.index else { return }
        web?.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }

    @objc private func background() {
        suspended = true
        stop()
        web?.isHidden = true
        web?.stopLoading()
    }

    @objc private func foreground() {
        guard suspended else { return }
        suspended = false
        load()
    }

    private func isClient(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, let index = Self.index else { return false }
        return url.standardizedFileURL == index.standardizedFileURL
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let allowed = action.targetFrame?.isMainFrame == true && isClient(action.request.url)
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        stop()
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        webView.isHidden = suspended
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        stop()
        load()
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard !suspended, message.webView === web, message.frameInfo.isMainFrame,
              isClient(message.frameInfo.request.url), isClient(web?.url),
              let body = message.body as? [String: Any],
              let id = body["id"] as? String, !id.isEmpty, id.utf8.count <= 128,
              let type = body["type"] as? String else { return }
        switch type {
        case "fullscreen":
            if let enabled = body["enabled"] as? Bool { setImmersive?(enabled) }
        case "library", "save", "forget":
            if type != "library" { library.update(body, deleting: type == "forget") }
            web?.callAsyncJavaScript("window.harborProfiles(profiles)", arguments: ["profiles": library.profiles],
                                     in: nil, in: .page, completionHandler: nil)
        case "open":
            stop()
            guard let address = body["host"] as? String, MacAddress.accepts(address),
                  let numeric = IPv4Address(address) else {
                emit(id, "error", "Check the Tailscale IPv4 address.")
                emit(id, "close")
                return
            }
            open(id, host: .ipv4(numeric))
        case "send" where id == channelID:
            guard let socket else { return }
            guard let payload = body["data"] as? String,
                  payload.utf8.count <= 12 * 1024 * 1024,
                  let bytes = Data(base64Encoded: payload),
                  pendingBytes + bytes.count <= 8 * 1024 * 1024 else {
                stop(error: "The outgoing message was too large.")
                return
            }
            let length = bytes.count
            pendingBytes += length
            socket.send(content: bytes, completion: .contentProcessed { [weak self, weak socket] error in
                MainActor.assumeIsolated {
                    guard let self, let socket, self.socket === socket else { return }
                    self.pendingBytes -= length
                    if error != nil { self.stop(error: "The Mac closed the connection.") }
                }
            })
        case "close" where id == channelID:
            stop()
        default:
            break
        }
    }

    private func open(_ id: String, host: NWEndpoint.Host) {
        let options = NWProtocolTCP.Options()
        options.noDelay = true
        let connection = NWConnection(host: host, port: Self.port, using: NWParameters(tls: nil, tcp: options))
        socket = connection
        channelID = id
        timeout = Task { [weak self, weak connection] in
            try? await Task.sleep(for: .seconds(12))
            guard !Task.isCancelled, let self, let connection, self.socket === connection else { return }
            self.stop(error: "Couldn’t reach the Mac. Check Tailscale and Screen Sharing.")
        }
        connection.stateUpdateHandler = { [weak self, weak connection] state in
            MainActor.assumeIsolated {
                guard let self, let connection, self.socket === connection else { return }
                switch state {
                case .ready:
                    self.timeout?.cancel()
                    self.emit(id, "open") { [weak self, weak connection] in
                        guard let self, let connection, self.socket === connection else { return }
                        self.receive(connection, id)
                    }
                case .failed, .cancelled:
                    self.stop(error: "Connection lost. Check Tailscale and Screen Sharing.")
                default:
                    break
                }
            }
        }
        connection.start(queue: .main)
    }

    private func receive(_ connection: NWConnection, _ id: String) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 128 * 1024) {
            [weak self, weak connection] data, _, eof, error in
            MainActor.assumeIsolated {
                guard let self, let connection, self.socket === connection else { return }
                let next: () -> Void = { [weak self, weak connection] in
                    guard let self, let connection, self.socket === connection else { return }
                    if error != nil {
                        self.stop(error: "The connection to your Mac was interrupted.")
                    } else if eof {
                        self.stop()
                    } else {
                        self.receive(connection, id)
                    }
                }
                // Backpressure: only read the next chunk after JavaScript consumed this one.
                if let data, !data.isEmpty {
                    self.emit(id, "data", data.base64EncodedString(), completion: next)
                } else {
                    next()
                }
            }
        }
    }

    private func stop(error: String? = nil) {
        timeout?.cancel()
        timeout = nil
        socket?.stateUpdateHandler = nil
        socket?.cancel()
        socket = nil
        pendingBytes = 0
        let id = channelID
        channelID = nil
        guard let id, !suspended else { return }
        if let error { emit(id, "error", error) }
        emit(id, "close")
    }

    private func emit(_ id: String, _ type: String, _ value: String = "", completion: (() -> Void)? = nil) {
        guard let web, isClient(web.url) else { return }
        let coder = JSONEncoder()
        coder.outputFormatting = .withoutEscapingSlashes
        guard let arguments = try? coder.encode([id, type, value]) else { return }
        let script = "window.harborEvent(...\(String(decoding: arguments, as: UTF8.self))); void 0"
        let active = socket
        web.evaluateJavaScript(script) { [weak self, weak active] _, error in
            if error != nil {
                if let self, let active, self.socket === active { self.stop() }
                return
            }
            completion?()
        }
    }
}
