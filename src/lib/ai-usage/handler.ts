/**
 * GET /api/ai-usage の認証と応答（#424）。DB とトークン取得は引数で受け取り、route.ts が本物を渡す。
 */

import { createHash, timingSafeEqual } from "node:crypto";

import { buildAiUsageResponse, type AiUsageRow } from "@/lib/ai-usage/usage";

/** issue-deck の共有トークン名。status-hub も同じ値を付けて呼ぶ。 */
export const OPS_API_TOKEN_NAME = "OPS_API_TOKEN";

export type AiUsageDeps = {
  loadToken: (name: string) => Promise<string | null>;
  loadRows: (now: Date) => Promise<AiUsageRow[]>;
};

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export async function handleAiUsage(
  request: Request,
  deps: AiUsageDeps,
  now = new Date(),
): Promise<Response> {
  const presented = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  // 認証の無い呼び出しで共有トークン API を叩かない
  const expected = presented ? await deps.loadToken(OPS_API_TOKEN_NAME) : null;

  // 期待値が取れないときも拒否する（開く方へは倒さない）
  if (!presented || !expected || !timingSafeEqual(digest(presented), digest(expected))) {
    return json({ error: "認証が必要です" }, 401);
  }

  return json(buildAiUsageResponse(await deps.loadRows(now), now));
}
