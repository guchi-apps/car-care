/**
 * iOSアプリ（`ios/`。本番のWeb版を表示する WKWebView）とのログインの取り決め。
 *
 * Google は埋め込み WebView でのログインを拒むため、アプリは認可画面だけを認証シートで開く。
 * PKCE の検証値は `/auth/signin` が WebView の Cookie へ書くので、アプリは戻ってきた `code` を
 * WebView の `/auth/callback` へ渡すだけでよい（交換・許可判定は Web と同じ経路を通る）。
 */

/**
 * アプリへの戻り先。`ios/CarCare/AppConfig.swift` と一致させ、Supabase の Redirect URLs にも登録する。
 * 登録の照合が外れないよう、クエリは付けない（ログイン後の戻り先はアプリが覚えておく）。
 */
export const NATIVE_AUTH_REDIRECT_URL = "carcare://auth-callback";

export function oauthRedirectTo(params: {
  origin: string;
  next: string;
  native: boolean;
}): string {
  const { origin, next, native } = params;
  if (native) return NATIVE_AUTH_REDIRECT_URL;
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
