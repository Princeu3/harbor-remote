import SwiftUI
import WebKit

@main
struct HarborApp: App {
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color("LaunchBackground").ignoresSafeArea()
                DesktopView()
                    .ignoresSafeArea(.container)
                // Obscure the entire remote display before iOS snapshots the window.
                if phase != .active {
                    ZStack {
                        Color("LaunchBackground")
                        Image(systemName: "sailboat.fill")
                            .font(.system(size: 58))
                            .foregroundStyle(.indigo)
                    }.ignoresSafeArea()
                }
            }
            .preferredColorScheme(.light)
        }
    }
}

private struct DesktopView: UIViewRepresentable {
    func makeCoordinator() -> DesktopBridge { DesktopBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(context.coordinator, name: "harbor")
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.allowsLinkPreview = false
        view.allowsBackForwardNavigationGestures = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "LaunchBackground")
        context.coordinator.install(in: view)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: DesktopBridge) {
        coordinator.uninstall()
    }
}
