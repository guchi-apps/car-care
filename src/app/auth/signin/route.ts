import { NextResponse, type NextRequest } from "next/server";

import { accessApiBaseUrl, sendAccessHeartbeat } from "@/lib/access/client";
import { oauthRedirectTo } from "@/lib/native-app";
import { getRequestOrigin, safeNextPath } from "@/lib/request-origin";
import {
  buildAuthorizeUrl,
  createPendingLogin,
  isSsoEnabled,
  SSO_CALLBACK_PATH,
  SSO_PENDING_COOKIE,
  SSO_SIGNED_OUT_COOKIE,
} from "@/lib/sso/flow";
import { createClient } from "@/lib/supabase/server";

/**
 * ログインを開始する。共通ログインが有効なら StatusHub の入口へ、そうでなければ Google へ送る。
 *
 * ログインはクライアント JS のハイドレーションが完了していなくても動く必要があるため、
 * ブラウザ側で signInWithOAuth を呼ばず、サーバーで認可 URL を組み立ててリダイレクトする。
 * PKCE の検証値は Supabase のサーバークライアントが Cookie へ書き、/auth/callback が読む。
 */
export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  // iOSアプリは native=1 を付けて開き、戻り先をアプリで受ける（src/lib/native-app.ts）
  const native = request.nextUrl.searchParams.get("native") === "1";

  // iOSアプリは認証シートが Cookie を引き継がないため、共通ログインを使わず今の方式を続ける
  if (isSsoEnabled() && !native) return startSso(origin, next);

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: oauthRedirectTo({ origin, next, native }),
      // ここではリダイレクトせず URL だけ受け取り、こちらで 302 を返す。
      skipBrowserRedirect: true,
    },
  });

  if (error || !data.url) {
    console.error(
      "[car-care] Google ログインの開始に失敗:",
      error?.message ?? "URL が返らなかった",
    );
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  return withSignInStarted(NextResponse.redirect(data.url));
}

/** 本人がログインを始めたので、ログアウト後の「自動で入り直さない」印を外す */
function withSignInStarted(response: NextResponse): NextResponse {
  response.cookies.delete(SSO_SIGNED_OUT_COOKIE);
  return response;
}

async function startSso(origin: string, next: string): Promise<NextResponse> {
  // StatusHub が止まっていると、送った先がブラウザの接続エラーになる。先に届くことを確かめ、
  // 届かなければ再試行できるログイン画面で止める
  if (!(await sendAccessHeartbeat())) {
    return NextResponse.redirect(`${origin}/login?error=sso_unavailable`);
  }

  const pending = createPendingLogin(next);
  const response = NextResponse.redirect(
    buildAuthorizeUrl({
      baseUrl: accessApiBaseUrl(),
      redirectUri: `${origin}${SSO_CALLBACK_PATH}`,
      pending,
    }),
  );
  response.cookies.set(SSO_PENDING_COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https:"),
    path: "/auth/sso",
    maxAge: 600,
  });
  return withSignInStarted(response);
}
