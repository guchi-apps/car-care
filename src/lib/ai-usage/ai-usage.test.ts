import assert from "node:assert/strict";
import { test } from "node:test";

import { handleAiUsage } from "@/lib/ai-usage/handler";
import {
  buildAiUsageResponse,
  extractUsageRecords,
  LAST_24H_MS,
  LAST_7D_MS,
  type AiUsageRow,
} from "@/lib/ai-usage/usage";

const now = new Date("2026-12-18T00:00:00Z");

function row(ageMs: number, model = "model-a"): AiUsageRow {
  return {
    feature: "fuel-receipt",
    model,
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 3,
    cacheWriteTokens: 4,
    createdAt: new Date(now.getTime() - ageMs),
  };
}

test("応答の usage を1行にする", () => {
  assert.deepEqual(
    extractUsageRecords(
      {
        model: "model-a",
        usage: {
          input_tokens: 10,
          output_tokens: 2,
          cache_read_input_tokens: 3,
          cache_creation_input_tokens: null,
        },
      },
      "requested",
    ),
    [
      {
        model: "model-a",
        inputTokens: 10,
        outputTokens: 2,
        cacheReadTokens: 3,
        cacheWriteTokens: 0,
      },
    ],
  );
});

test("フォールバックした応答は試行ごとのモデルで数える", () => {
  const records = extractUsageRecords(
    {
      model: "fallback",
      usage: {
        input_tokens: 5,
        iterations: [
          { type: "message", input_tokens: 7 },
          { type: "fallback_message", model: "fallback", input_tokens: 5 },
        ],
      },
    },
    "requested",
  );

  assert.deepEqual(
    records.map((record) => [record.model, record.inputTokens]),
    [
      ["requested", 7],
      ["fallback", 5],
    ],
  );
});

test("機能×モデルごとに集計し、7日より前は数えない", () => {
  const { features } = buildAiUsageResponse(
    [
      row(0),
      row(LAST_24H_MS + 1),
      row(LAST_7D_MS + 1),
      row(LAST_24H_MS + 1, "model-b"),
    ],
    now,
  );

  assert.deepEqual(
    features.map((feature) => [
      feature.label,
      feature.model,
      feature.last24h.calls,
      feature.last7d.calls,
      feature.last7d.inputTokens,
    ]),
    [
      ["給油レシートの読み取り", "model-a", 1, 2, 20],
      ["給油レシートの読み取り", "model-b", 0, 1, 10],
    ],
  );
});

test("トークンが一致しなければ 401、一致すれば集計を返す", async () => {
  const deps = {
    loadToken: async () => "secret",
    loadRows: async () => [row(0)],
  };
  const call = (authorization?: string, loadToken = deps.loadToken) =>
    handleAiUsage(
      new Request("http://localhost/api/ai-usage", {
        headers: authorization ? { authorization } : {},
      }),
      { ...deps, loadToken },
      now,
    );

  assert.equal((await call()).status, 401);
  assert.equal((await call("Bearer wrong")).status, 401);
  assert.equal((await call("Bearer secret", async () => null)).status, 401);

  const ok = await call("Bearer secret");
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).features[0].last24h.calls, 1);
});
