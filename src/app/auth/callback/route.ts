import { NextResponse, type NextRequest } from "next/server";

import { completeLogin } from "@/lib/auth/complete-login";
import { getRequestOrigin, safeNextPath } from "@/lib/request-origin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    console.error(
      "[car-care] セッションの取得に失敗:",
      error?.message ?? "ユーザーが返らなかった",
    );
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  if (!(await completeLogin(supabase, data.user))) {
    return NextResponse.redirect(`${origin}/login?error=not_allowed`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
