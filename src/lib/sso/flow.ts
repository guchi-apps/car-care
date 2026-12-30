/**
 * 共通ログイン（SSO。guchi-apps/status-hub の docs/sso-gateway.md）の、副作用の無い部分。
 * 運用の説明は docs/sso.md。
 */
import { createHash, randomBytes } from "node:crypto";

export const SSO_APP_ID = "car-care";
export const SSO_CALLBACK_PATH = "/auth/sso/callback";
/**
 * 認可を始めたブラウザに state・PKCE の検証値・戻り先を持たせる Cookie の接頭辞。
 * 1件にまとめると、複数タブで同時に始めたとき後の開始が先の値を上書きするため、state ごとに分ける
 */
const SSO_PENDING_COOKIE_PREFIX = "car-care-sso-pending.";
/** /auth/signin でも古い Cookie を数えて消せるように、/auth/sso ではなく /auth にする */
export const SSO_PENDING_COOKIE_PATH = "/auth";
/** 同時に持つ開始の上限。Cookie ヘッダーが膨らみ続けないようにする */
const SSO_PENDING_LIMIT = 5;

export function ssoPendingCookieName(state: string): string {
  return `${SSO_PENDING_COOKIE_PREFIX}${state}`;
}

/** 新しい1件を足す前に消す Cookie 名。ブラウザは同じパスの Cookie を古い順に送る */
export function stalePendingCookieNames(cookieNames: string[]): string[] {
  const pending = cookieNames.filter((name) => name.startsWith(SSO_PENDING_COOKIE_PREFIX));
  return pending.slice(0, Math.max(0, pending.length - (SSO_PENDING_LIMIT - 1)));
}
/** ログアウト後、本人がログインを押すまで自動の共通ログインを止める Cookie */
export const SSO_SIGNED_OUT_COOKIE = "car-care-signed-out";
export const SSO_SIGNED_OUT_MAX_AGE = 400 * 24 * 60 * 60;

/** 切り戻しはこの設定1つ。未設定・"1" 以外は旧ログイン（このアプリから直接 Google） */
export function isSsoEnabled(): boolean {
  return process.env.SSO_ENABLED === "1";
}

export type PendingLogin = { state: string; verifier: string; next: string };

export function createPendingLogin(next: string): PendingLogin {
  return {
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    next,
  };
}

export function parsePendingLogin(value: string | undefined): PendingLogin | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<PendingLogin>;
    const { state, verifier, next } = parsed;
    if (!state || !verifier || typeof next !== "string") return null;
    return { state, verifier, next };
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(params: {
  baseUrl: string;
  redirectUri: string;
  pending: PendingLogin;
}): string {
  const url = new URL("/sso/authorize", params.baseUrl);
  url.searchParams.set("app", SSO_APP_ID);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("state", params.pending.state);
  url.searchParams.set(
    "code_challenge",
    createHash("sha256").update(params.pending.verifier).digest("base64url"),
  );
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

/**
 * 未ログインで保護ページを開いたときに、操作なしで共通ログインへ送ってよいか。
 *
 * - 画面を開く GET だけ（RSC・fetch・Server Action は別オリジンへ追従できない）
 * - ログアウト直後は送らない（送ると、すぐ自動で入り直してしまう）
 * - iOSアプリは送らない（WebView の中では Google がログインを拒む。今のログイン方式を続ける）
 */
export function shouldAutoStartSso(params: {
  method: string;
  accept: string | null;
  userAgent: string | null;
  signedOut: boolean;
}): boolean {
  return (
    params.method === "GET" &&
    Boolean(params.accept?.includes("text/html")) &&
    !params.userAgent?.includes("CarCareIOS") &&
    !params.signedOut
  );
}

/**
 * アクセストークンの `amr` から、セッションを作った時刻（秒）を読む。更新しても変わらない。
 * **署名は確かめないので、`auth.getUser()` が通ったトークンにだけ使う。**
 */
export function sessionStartedAt(accessToken: string): number | null {
  try {
    const payload = JSON.parse(
      Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { amr?: Array<{ timestamp?: unknown }> };
    const times = (payload.amr ?? [])
      .map((entry) => entry.timestamp)
      .filter((value): value is number => typeof value === "number");
    return times.length > 0 ? Math.min(...times) : null;
  } catch {
    return null;
  }
}

/** 全アプリからのログアウト以前に作ったセッションか。作った時刻が読めなければ破棄する側に倒す */
export function isSessionCutOff(
  startedAt: number | null,
  sessionsInvalidBefore: number | null | undefined,
): boolean {
  if (sessionsInvalidBefore === null || sessionsInvalidBefore === undefined) return false;
  return startedAt === null || startedAt <= sessionsInvalidBefore;
}
