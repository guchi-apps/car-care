/** 共通ログインのコードを、StatusHub で Supabase の引換値へ換える（サーバーからだけ呼ぶ）。 */
import { accessApiBaseUrl, fetchWithAppToken } from "@/lib/access/client";

export type Exchanged = { tokenHash: string; userId: string };

export async function exchangeSsoCode(input: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<Exchanged> {
  // 401（トークンの再発行直後）はコードを使う前に返るので、読み直して再試行してよい
  const response = await fetchWithAppToken(
    `${accessApiBaseUrl()}/api/access/v1/sso/exchange`,
    input,
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const body = (await response.json()) as Record<string, unknown>;
  if (typeof body.tokenHash !== "string" || typeof body.userId !== "string") {
    throw new Error("unexpected payload");
  }
  return { tokenHash: body.tokenHash, userId: body.userId };
}
