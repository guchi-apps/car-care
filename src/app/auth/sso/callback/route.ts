import { NextResponse, type NextRequest } from "next/server";

import { completeLogin } from "@/lib/auth/complete-login";
import { getRequestOrigin, safeNextPath } from "@/lib/request-origin";
import { exchangeSsoCode } from "@/lib/sso/exchange";
import {
  isSsoEnabled,
  parsePendingLogin,
  SSO_CALLBACK_PATH,
  SSO_PENDING_COOKIE,
} from "@/lib/sso/flow";
import { createClient } from "@/lib/supabase/server";
import { signOutThisApp } from "@/lib/supabase/sign-out";

/**
 * 共通ログインの戻り先。コードの交換はこのサーバーが行い、できたセッションの user.id が
 * 交換の応答と一致することを確かめる。失敗は自動で再試行せず、ログイン画面で止める。
 */
export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const pending = parsePendingLogin(
    request.cookies.get(SSO_PENDING_COOKIE)?.value,
  );
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");

  function finish(path: string) {
    const response = NextResponse.redirect(`${origin}${path}`);
    // state と検証値は1回限り
    response.cookies.set(SSO_PENDING_COOKIE, "", { path: "/auth/sso", maxAge: 0 });
    return response;
  }
  const failed = () => finish("/login?error=auth_failed");

  if (!isSsoEnabled() || !code || !pending || state !== pending.state) {
    return failed();
  }

  try {
    const exchanged = await exchangeSsoCode({
      code,
      redirectUri: `${origin}${SSO_CALLBACK_PATH}`,
      codeVerifier: pending.verifier,
    });

    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: exchanged.tokenHash,
      type: "email",
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? "ユーザーが返らなかった");
    }
    if (data.user.id !== exchanged.userId) {
      await signOutThisApp(supabase);
      throw new Error("交換の応答とセッションの user.id が一致しない");
    }

    if (!(await completeLogin(supabase, data.user))) {
      return finish("/login?error=not_allowed");
    }
  } catch (error) {
    console.error(
      "[car-care] 共通ログインに失敗:",
      error instanceof Error ? error.message : "unknown error",
    );
    return failed();
  }

  return finish(safeNextPath(pending.next));
}
