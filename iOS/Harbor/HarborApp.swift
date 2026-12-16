import SwiftUI
import WebKit

@main
struct HarborApp: App {
    @State private var immersive = false
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color("LaunchBackground").ignoresSafeArea()
                DesktopView(immersive: $immersive)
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
            .statusBarHidden(immersive)
            .persistentSystemOverlays(immersive ? .hidden : .automatic)
            .onChange(of: phase) { _, state in
                if state == .background { immersive = false }
            }
        }
    }
}

private struct DesktopView: UIViewRepresentable {
    @Binding var immersive: Bool
    func makeCoordinator() -> DesktopBridge {
        let bridge = DesktopBridge()
        bridge.setImmersive = { immersive = $0 }
        return bridge
    }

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
