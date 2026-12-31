import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { sendPaymentImport } from "@/lib/kakeibo/client";
import { ASSET_MANAGER_IMPORT_TOKEN_NAME } from "@/lib/kakeibo/config";
import { forgetSharedToken } from "@/lib/shared-token";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

const payload = {
  externalId: "test-1",
  date: "2026-01-01",
  amount: 1000,
  place: "テスト店",
  name: "テスト品",
};

beforeEach(() => {
  process.env.ISSUE_DECK_URL = "https://deck.example";
  process.env.SHARED_TOKEN_API_SECRET = "api-secret";
  process.env.ASSET_MANAGER_URL = "https://asset.example";
  delete process.env.ASSET_MANAGER_IMPORT_SECRET;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
  forgetSharedToken(ASSET_MANAGER_IMPORT_TOKEN_NAME);
});

/** 共有トークンAPIと取り込み口を差し替え、取り込み口へ届いた Bearer を集める。 */
function stubFetch(tokens: Record<string, string>, accepted: string) {
  const sent: string[] = [];

  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));

    if (url.pathname === "/api/shared-tokens") {
      const value = tokens[url.searchParams.get("name") ?? ""];
      return value
        ? Response.json({ value })
        : new Response(null, { status: 404 });
    }

    const bearer = new Headers(init?.headers).get("authorization") ?? "";
    sent.push(bearer.replace("Bearer ", ""));

    return bearer === `Bearer ${accepted}`
      ? Response.json({ status: "imported", receiptId: 1 })
      : Response.json({ reason: "Unauthorized" }, { status: 401 });
  }) as typeof fetch;

  return sent;
}

const tokens = { [ASSET_MANAGER_IMPORT_TOKEN_NAME]: "dedicated" };

test("専用の値で送る", async () => {
  const sent = stubFetch(tokens, "dedicated");

  assert.equal((await sendPaymentImport(payload)).status, "imported");
  assert.deepEqual(sent, ["dedicated"]);
});

test("専用の値が401なら、送り直さず unauthorized。次回は取り直す", async () => {
  stubFetch(tokens, "reissued");
  await assert.rejects(sendPaymentImport(payload), { reason: "unauthorized" });

  const sent = stubFetch(
    { [ASSET_MANAGER_IMPORT_TOKEN_NAME]: "reissued" },
    "reissued",
  );
  assert.equal((await sendPaymentImport(payload)).status, "imported");
  assert.deepEqual(sent, ["reissued"]);
});

test("専用の値が取れなければ、ローカル開発の環境変数で送る", async () => {
  process.env.ASSET_MANAGER_IMPORT_SECRET = "local";
  const sent = stubFetch({}, "local");

  assert.equal((await sendPaymentImport(payload)).status, "imported");
  assert.deepEqual(sent, ["local"]);
});

test("どちらも無ければ notConfigured で、送らない", async () => {
  const sent = stubFetch({}, "other");

  await assert.rejects(sendPaymentImport(payload), { reason: "notConfigured" });
  assert.deepEqual(sent, []);
});
