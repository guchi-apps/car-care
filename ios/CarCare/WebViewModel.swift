import Combine
import Network
import SwiftUI
import UIKit
import WebKit

/// Web版を開く WKWebView と、その読み込み状態を持つ。
final class WebViewModel: NSObject, ObservableObject {
    @Published private(set) var failure: LoadFailure?
    @Published private(set) var isRetrying = false

    let webView: WKWebView

    private let auth = NativeAuth()
    private let pathMonitor = NWPathMonitor()
    private var isNetworkAvailable = true
    private var hasStarted = false
    /// 最後に開こうとしたメインフレームのURL。読み込みに失敗すると `webView.url` は
    /// 直前に表示できていた画面のままなので、再試行はこちらを開き直す
    private var lastRequestedURL: URL?
    /// ログイン後の戻り先（`/auth/signin` の `next`）
    private var loginNext: String?

    override init() {
        let configuration = WKWebViewConfiguration()
        // Cookie（Supabaseのセッション）を端末に残し、再起動後もログインを保つ
        configuration.websiteDataStore = .default()
        configuration.applicationNameForUserAgent = AppConfig.userAgentApplicationName

        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        // 読み込み前の一瞬に白い面が出ないよう、画面の背景と同じ色を下地にする
        webView.isOpaque = false
        webView.backgroundColor = UIColor(named: "HeaderBand")
        webView.scrollView.backgroundColor = UIColor(named: "HeaderBand")
    }

    deinit {
        pathMonitor.cancel()
    }

    func startIfNeeded() {
        guard !hasStarted else { return }
        hasStarted = true

        pathMonitor.pathUpdateHandler = { [weak self] path in
            let available = path.status == .satisfied
            DispatchQueue.main.async { self?.networkChanged(available: available) }
        }
        pathMonitor.start(queue: .main)
        load(AppConfig.baseURL)
    }

    func retry() {
        isRetrying = true
        // 認証の途中のURL（一度きりの認可コードを含む）は開き直さず、起動画面からやり直す
        if let url = lastRequestedURL, !url.path().hasPrefix("/auth/") {
            load(url)
        } else {
            load(AppConfig.baseURL)
        }
    }

    private func load(_ url: URL) {
        lastRequestedURL = url
        webView.load(URLRequest(url: url))
    }

    private func networkChanged(available: Bool) {
        let recovered = available && !isNetworkAvailable
        isNetworkAvailable = available
        if recovered, failure == .offline { retry() }
    }

    private func fail(with error: Error) {
        let nsError = error as NSError
        // 別の読み込みに置き換わった・自分で止めた（認証シートへの切り替え・5xx）場合は失敗扱いにしない
        if nsError.domain == NSURLErrorDomain, nsError.code == NSURLErrorCancelled { return }
        if nsError.domain == "WebKitErrorDomain", nsError.code == 102 { return }

        isRetrying = false
        let offlineCodes: Set<Int> = [
            NSURLErrorNotConnectedToInternet,
            NSURLErrorNetworkConnectionLost,
            NSURLErrorDataNotAllowed,
            NSURLErrorInternationalRoamingOff,
        ]
        if !isNetworkAvailable || (nsError.domain == NSURLErrorDomain && offlineCodes.contains(nsError.code)) {
            failure = .offline
        } else {
            failure = .server(status: nil)
        }
    }

    private func openExternally(_ url: URL) {
        guard AppConfig.canOpenExternally(url) else { return }
        UIApplication.shared.open(url)
    }

    // MARK: - ログイン

    /// 認証シートで Google → Supabase と進み、`carcare://auth-callback?code=...` で戻る。
    /// 認可コードはWebViewへ渡し、Web版と同じ `/auth/callback` が交換する
    private func startLogin(authorizeURL: URL) {
        auth.start(url: authorizeURL) { [weak self] result in
            guard let self else { return }
            switch result {
            case .callback(let callbackURL):
                self.finishLogin(callbackURL: callbackURL)
            case .failed:
                self.showLoginError()
            case .cancelled:
                break
            }
        }
    }

    private func finishLogin(callbackURL: URL) {
        guard
            callbackURL.scheme == AppConfig.authCallbackScheme,
            callbackURL.host() == "auth-callback",
            let code = AppConfig.queryValue("code", in: callbackURL), !code.isEmpty
        else {
            showLoginError()
            return
        }
        var query = [URLQueryItem(name: "code", value: code)]
        if let loginNext { query.append(URLQueryItem(name: "next", value: loginNext)) }
        load(AppConfig.appURL(path: "/auth/callback", query: query))
    }

    private func showLoginError() {
        load(AppConfig.appURL(path: "/login", query: [URLQueryItem(name: "error", value: "auth_failed")]))
    }
}

// MARK: - 画面遷移

extension WebViewModel: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        if ["about", "blob", "data"].contains(url.scheme ?? "") { return .allow }
        // iframeの中は触らない。新しいウインドウ（targetFrame が nil）は createWebViewWith で扱う
        guard let frame = navigationAction.targetFrame, frame.isMainFrame else { return .allow }

        // サーバーのリダイレクトもここを通る
        if AppConfig.isNativeAuthorizeURL(url) {
            startLogin(authorizeURL: url)
            return .cancel
        }

        guard AppConfig.isAppURL(url) else {
            openExternally(url)
            return .cancel
        }

        // Web側のリンクは素の `/auth/signin` のまま。アプリからであることを足して開き直す
        if AppConfig.isWebSignIn(url) {
            loginNext = AppConfig.queryValue("next", in: url)
            var query = [URLQueryItem(name: "native", value: "1")]
            if let loginNext { query.append(URLQueryItem(name: "next", value: loginNext)) }
            load(AppConfig.appURL(path: "/auth/signin", query: query))
            return .cancel
        }

        lastRequestedURL = url
        return .allow
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse
    ) async -> WKNavigationResponsePolicy {
        // Apache の 502/503（バックエンドの再起動中など）を、素のエラーページのまま見せない
        if navigationResponse.isForMainFrame,
           let response = navigationResponse.response as? HTTPURLResponse,
           response.statusCode >= 500 {
            isRetrying = false
            failure = .server(status: response.statusCode)
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isRetrying = false
        failure = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail(with: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fail(with: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // メモリ不足などでWebの描画プロセスが落ちると、白い画面のまま戻らない
        load(lastRequestedURL ?? AppConfig.baseURL)
    }
}

// MARK: - 新しいウインドウ・ダイアログ

extension WebViewModel: WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // target="_blank" のリンク。アプリの画面なら同じWebViewで、外部ならSafari等で開く
        if let url = navigationAction.request.url {
            if AppConfig.isAppURL(url) {
                load(url)
            } else {
                openExternally(url)
            }
        }
        return nil
    }

    // 未実装だと confirm() が黙って false になり、確認してから消す操作が効かなくなる
    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async -> Bool {
        await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "キャンセル", style: .cancel) { _ in continuation.resume(returning: false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in continuation.resume(returning: true) })
            if !present(alert) { continuation.resume(returning: false) }
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in continuation.resume() })
            if !present(alert) { continuation.resume() }
        }
    }

    private func present(_ alert: UIAlertController) -> Bool {
        var presenter = webView.window?.rootViewController
        while let next = presenter?.presentedViewController { presenter = next }
        guard let presenter else { return false }
        presenter.present(alert, animated: true)
        return true
    }
}

struct WebViewContainer: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
