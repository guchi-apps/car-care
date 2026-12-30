/**
 * ログインでセッションができた後の共通処理。旧ログイン（/auth/callback）と
 * 共通ログイン（/auth/sso/callback）の両方が通る。
 */
import type { SupabaseClient, User } from "@supabase/supabase-js";

import { isUserAllowed } from "@/lib/access/client";
import { prisma } from "@/lib/prisma";
import { signOutThisApp } from "@/lib/supabase/sign-out";

/** 利用が許可されていれば users と対応づけて true。許可外はセッションを破棄して false。 */
export async function completeLogin(
  supabase: { auth: Pick<SupabaseClient["auth"], "signOut"> },
  user: User,
): Promise<boolean> {
  const email = user.email ?? null;

  // 共有 Supabase プロジェクトを他アプリと共用しているため、Supabase でログインできることと
  // Car Care を使ってよいことは別に判定する（StatusHub の共通アクセス設定）。許可外のアカウントは Car Care 側のユーザーを
  // 作らず、このアプリのセッションも破棄する（他アプリのセッションは巻き込まない）。
  if (!(await isUserAllowed(user))) {
    await signOutThisApp(supabase);
    return false;
  }

  const metadata = user.user_metadata as Record<string, unknown>;
  const name =
    (metadata.full_name as string) ?? (metadata.name as string) ?? null;
  const image = (metadata.avatar_url as string) ?? null;

  await linkSupabaseUser({ supabaseUserId: user.id, email: email!, name, image });
  return true;
}

/**
 * Supabase のユーザーと Car Care の users レコードを対応づける。
 *
 * users.id は車両・給油・メンテナンスの外部キーに使われているため差し替えられない。
 * Supabase 移行前から存在するユーザーは supabase_user_id が NULL のままなので、
 * 初回ログイン時にメールアドレスで見つけて紐付ける（＝既存データがそのまま引き継がれる）。
 */
async function linkSupabaseUser(params: {
  supabaseUserId: string;
  email: string;
  name: string | null;
  image: string | null;
}): Promise<void> {
  const { supabaseUserId, email, name, image } = params;

  const linked = await prisma.user.findUnique({ where: { supabaseUserId } });
  if (linked) {
    await prisma.user.update({
      where: { id: linked.id },
      data: { email, name, image },
    });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { supabaseUserId, name, image },
    });
    return;
  }

  await prisma.user.create({
    data: { supabaseUserId, email, name, image },
  });
}
