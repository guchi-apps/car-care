import AuthenticationServices
import UIKit

/// 認証シート（ASWebAuthenticationSession）の結果。
enum NativeAuthResult {
    /// 戻り先のURL（`carcare://auth-callback?...`）。中身の解釈は呼び出し側が行う
    case callback(URL)
    case failed
    case cancelled
}

/// Googleのログインを iOS 標準の認証シートで行う。
///
/// シートとWKWebViewはCookieを共有しない。アプリが受け取るのは認可コードだけで、コードの交換に要る
/// PKCEの検証値はWebViewのCookieにある。アクセストークン・リフレッシュトークンはこのクラスを通らない。
final class NativeAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    func start(url: URL, completion: @escaping (NativeAuthResult) -> Void) {
        // 連打で2枚目のシートを出さない
        guard session == nil else { return }

        let session = ASWebAuthenticationSession(
            url: url,
            callback: .customScheme(AppConfig.authCallbackScheme)
        ) { [weak self] callbackURL, error in
            DispatchQueue.main.async {
                self?.session = nil
                completion(Self.result(callbackURL: callbackURL, error: error))
            }
        }
        session.presentationContextProvider = self
        self.session = session

        if !session.start() {
            self.session = nil
            completion(.failed)
        }
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            let windows = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap(\.windows)
            return windows.first(where: \.isKeyWindow) ?? windows.first ?? ASPresentationAnchor()
        }
    }

    private static func result(callbackURL: URL?, error: Error?) -> NativeAuthResult {
        if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
            return .cancelled
        }
        guard let callbackURL else { return .failed }
        return .callback(callbackURL)
    }
}
