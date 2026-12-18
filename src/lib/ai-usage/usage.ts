/**
 * AI（Claude API）の使用量の記録と集計の、DB を持ち込まない部分（#424）。
 *
 * 応答の形の正は guchi-apps/status-hub の README「アプリ別のAI利用」。**1行でも形が違うと
 * status-hub は応答全体を採用しない**ため、数値はすべて負でない整数で返す。
 */

/** AI を呼ぶ機能。呼び出し箇所を足したらここへ足す。値は status-hub の画面に出す名前。 */
export const AI_FEATURE_LABELS = {
  "fuel-receipt": "給油レシートの読み取り",
} as const;

export type AiFeature = keyof typeof AI_FEATURE_LABELS;

export type AiUsageTokens = {
  /** キャッシュに載らなかった分。 */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

export type AiUsageRecord = AiUsageTokens & { model: string };

type AnthropicTokens = {
  input_tokens?: unknown;
  output_tokens?: unknown;
  cache_read_input_tokens?: unknown;
  cache_creation_input_tokens?: unknown;
};

export type AnthropicResponseUsage = {
  model?: unknown;
  usage?: AnthropicTokens & {
    iterations?: (AnthropicTokens & { type?: unknown; model?: unknown })[] | null;
  };
};

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}

function toTokens(usage: AnthropicTokens | undefined): AiUsageTokens {
  return {
    inputTokens: toCount(usage?.input_tokens),
    outputTokens: toCount(usage?.output_tokens),
    cacheReadTokens: toCount(usage?.cache_read_input_tokens),
    cacheWriteTokens: toCount(usage?.cache_creation_input_tokens),
  };
}

function toModel(value: unknown, fallback: string): string {
  return typeof value === "string" && value ? value : fallback;
}

/**
 * Messages API の応答から、記録する行を作る。
 *
 * サーバー側フォールバックが働くと、最上位の `usage` は返答を作った試行の分だけになり、
 * 試行ごと（モデルごと）の内訳は `usage.iterations` に入る。あればそちらを1試行1行で数える。
 */
export function extractUsageRecords(
  response: AnthropicResponseUsage,
  requestedModel: string,
): AiUsageRecord[] {
  const servedModel = toModel(response.model, requestedModel);
  const iterations = response.usage?.iterations;

  if (!iterations?.length) {
    return [{ model: servedModel, ...toTokens(response.usage) }];
  }

  return iterations.map((iteration) => ({
    model: toModel(
      iteration.model,
      iteration.type === "fallback_message" ? servedModel : requestedModel,
    ),
    ...toTokens(iteration),
  }));
}

export const LAST_24H_MS = 24 * 60 * 60 * 1000;
export const LAST_7D_MS = 7 * LAST_24H_MS;

export type AiUsageRow = AiUsageRecord & { feature: string; createdAt: Date };

export type AiUsageTotals = AiUsageTokens & { calls: number };

export type AiUsageResponse = {
  features: {
    label: string;
    model: string;
    last24h: AiUsageTotals;
    last7d: AiUsageTotals;
  }[];
};

function emptyTotals(): AiUsageTotals {
  return {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
}

function add(totals: AiUsageTotals, row: AiUsageTokens): void {
  totals.calls += 1;
  totals.inputTokens += row.inputTokens;
  totals.outputTokens += row.outputTokens;
  totals.cacheReadTokens += row.cacheReadTokens;
  totals.cacheWriteTokens += row.cacheWriteTokens;
}

/** 機能×モデルごとに1行。7日より前の行は数えない。呼び出しが無ければ `features: []`。 */
export function buildAiUsageResponse(
  rows: readonly AiUsageRow[],
  now: Date,
): AiUsageResponse {
  const features = new Map<string, AiUsageResponse["features"][number]>();

  for (const row of rows) {
    const age = now.getTime() - row.createdAt.getTime();
    if (age > LAST_7D_MS) continue;

    const key = JSON.stringify([row.feature, row.model]);
    let feature = features.get(key);
    if (!feature) {
      feature = {
        // 識別子を変えて古い行が残っていても、黙って捨てず識別子のまま出す
        label:
          (AI_FEATURE_LABELS as Record<string, string>)[row.feature] ??
          row.feature,
        model: row.model,
        last24h: emptyTotals(),
        last7d: emptyTotals(),
      };
      features.set(key, feature);
    }

    add(feature.last7d, row);
    if (age <= LAST_24H_MS) add(feature.last24h, row);
  }

  return {
    features: [...features.values()].sort(
      (a, b) =>
        a.label.localeCompare(b.label, "ja") || a.model.localeCompare(b.model),
    ),
  };
}
