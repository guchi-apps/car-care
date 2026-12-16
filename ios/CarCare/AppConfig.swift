import Foundation

/// Web版とアプリの間で取り決めている値。
enum AppConfig {
    /// 表示する本番のWeb版
    static let baseURL = URL(string: "https://car.gucchii.com")!

    /// ログインの戻り先。Web側の `src/lib/native-app.ts` の `NATIVE_AUTH_REDIRECT_URL` と、
    /// SupabaseのRedirect URLsの登録に一致させる。認証シートが受けるだけなので、
    /// Info.plistへのURLスキーム登録は要らない
    static let authCallbackScheme = "carcare"
    static let authCallbackURL = "carcare://auth-callback"

    /// `CarCareCamera` は「カメラの用途説明が入ったビルド」の目印。Web版はこれがあるときだけ
    /// 「レシートから入力」を出す（`src/components/fuel-receipt-input.tsx`。#412）
    static let userAgentApplicationName = "CarCareIOS CarCareCamera"

    static func isAppURL(_ url: URL) -> Bool {
        url.scheme == baseURL.scheme && url.host() == baseURL.host() && url.port == baseURL.port
    }

    static func queryValue(_ name: String, in url: URL) -> String? {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?.first(where: { $0.name == name })?.value
    }

    /// 本番のWeb版のURLを組み立てる
    static func appURL(path: String, query: [URLQueryItem] = []) -> URL {
        var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)!
        components.path = path
        components.queryItems = query.isEmpty ? nil : query
        return components.url ?? baseURL
    }

    /// ログイン開始（`/auth/signin`）で、アプリからであることをまだ伝えていない
    static func isWebSignIn(_ url: URL) -> Bool {
        isAppURL(url) && url.path() == "/auth/signin" && queryValue("native", in: url) != "1"
    }

    /// アプリの戻り先を指定したSupabaseの認可URL。Googleは埋め込みWebViewでのログインを拒むので、認証シートへ出す
    static func isNativeAuthorizeURL(_ url: URL) -> Bool {
        url.scheme == "https"
            && url.path() == "/auth/v1/authorize"
            && queryValue("redirect_to", in: url) == authCallbackURL
    }

    /// Safari・電話・地図など、アプリの外へ渡してよいURL
    static func canOpenExternally(_ url: URL) -> Bool {
        ["https", "http", "mailto", "tel", "maps"].contains(url.scheme ?? "")
    }
}
