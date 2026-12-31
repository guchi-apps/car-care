import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy-session";

export default async function proxy(request: NextRequest) {
  return updateSession(request);
}

// sw.js は未ログインでも 200 で返す必要がある。ここを通すとログアウト時に /login への
// リダイレクトが HTML で返り、MIME タイプ違いで Service Worker の更新が失敗する。
//
// 除外は拡張子ではなく、public/ 配下に実在する静的アセットのパスだけを名指しで列挙する。
// 拡張子一致（例: `.*\.(?:svg|png)$`）だと、動的ルート（例: /vehicles/[id]）の id 部分が
// 同じ拡張子で終わるときにも一致してしまい、そのパスは proxy を経由しなくなる。
// proxy を経由しないパスは、後段が外から来た利用者IDヘッダーをそのまま信じてしまうため、
// 認証なしで別の利用者として扱われる抜け道になっていた（GHSA-5hpm-2r4j-vpf6）。
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|icons|sw.js|file.svg$|globe.svg$|next.svg$|vercel.svg$|window.svg$).*)",
  ],
};
