import { NextResponse, type NextRequest } from "next/server";

import { getRequestOrigin } from "@/lib/request-origin";
import {
  SSO_SIGNED_OUT_COOKIE,
  SSO_SIGNED_OUT_MAX_AGE,
} from "@/lib/sso/flow";
import { createClient } from "@/lib/supabase/server";
import { signOutThisApp } from "@/lib/supabase/sign-out";

/**
 * ログアウトする。このアプリのセッションだけを破棄し、共有 Supabase を使う他アプリの
 * ログイン状態には触れない（scope は signOutThisApp が local に固定する）。
 *
 * ログイン（/auth/signin）と同じく、クライアント JS のハイドレーション前でも押せる必要が
 * あるためフォームの POST で受ける。GET にしないのは、ブラウザやリンクの先読みで意図せず
 * ログアウトさせられることを避けるため。
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();

  const { error } = await signOutThisApp(supabase);
  if (error) {
    console.error("[car-care] ログアウトに失敗:", error.message);
  }

  // POST のリダイレクトは 303 で返す。既定の 307 のままだとリダイレクト先へも POST される。
  const response = NextResponse.redirect(
    new URL("/login", getRequestOrigin(request)),
    303,
  );
  // 共通ログインが残っていても、直後に自動で入り直さずログイン画面で止める
  response.cookies.set(SSO_SIGNED_OUT_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SSO_SIGNED_OUT_MAX_AGE,
  });
  return response;
}
