/**
 * AIDE の ETC 専用の読み取り口（`GET /api/money/etc-transactions`・guchi-apps/aide#1068）を読む（#388）。
 *
 * 返るのは ETC利用照会の口座の支払いだけで、項目は明細id・日付・金額・区間の4つ。
 * 認証は issue-deck の共有トークン `AIDE_CARCARE_ETC_TOKEN` だけを使う（取れない環境では取り込まない）。
 * **トークンの値はログ・例外メッセージに出さない。**
 */

import { forgetSharedToken, getSharedToken } from "@/lib/shared-token";

export const ETC_SHARED_TOKEN_NAME = "AIDE_CARCARE_ETC_TOKEN";

/** 本番では AIDE も同じ VPS で動く。ポートの正は `guchi-apps/docs` の `standards/ports.md`。 */
export const DEFAULT_AIDE_URL = "http://127.0.0.1:3114";

const TIMEOUT_MS = 10_000;

export type EtcTransaction = {
  id: number | null;
  /** `YYYY-MM-DD` */
  date: string;
  amount: number;
  section: string;
};

export type EtcSnapshot = {
  /** AIDE がまだ一度も巡回していない。 */
  empty: boolean;
  /** AIDE のキャッシュが古い。 */
  stale: boolean;
  /** 明細を漏れなく読めた暦月（`YYYYMM`）。 */
  months: string[];
  entries: EtcTransaction[];
};

export async function isEtcTokenAvailable(): Promise<boolean> {
  return (await getSharedToken(ETC_SHARED_TOKEN_NAME)) !== null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseEntry(value: unknown): EtcTransaction {
  if (
    !isRecord(value) ||
    typeof value.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
    typeof value.amount !== "number" ||
    !Number.isInteger(value.amount)
  ) {
    throw new Error("unexpected entry");
  }

  return {
    id: typeof value.id === "number" && Number.isSafeInteger(value.id) ? value.id : null,
    date: value.date,
    amount: value.amount,
    section: typeof value.section === "string" ? value.section : "",
  };
}

/** 形が想定と違えば例外にする。欠けた応答を「明細が消えた」と読まないため。 */
export function parseEtcSnapshot(payload: unknown): EtcSnapshot {
  if (!isRecord(payload) || !Array.isArray(payload.entries)) {
    throw new Error("unexpected payload");
  }

  return {
    empty: payload.empty !== false,
    stale: payload.stale !== false,
    months: Array.isArray(payload.months)
      ? payload.months.filter((month): month is string => typeof month === "string")
      : [],
    entries: payload.entries.map(parseEntry),
  };
}

async function request(token: string): Promise<Response> {
  const baseUrl = (process.env.AIDE_URL?.trim() || DEFAULT_AIDE_URL).replace(/\/+$/, "");

  return fetch(`${baseUrl}/api/money/etc-transactions`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
}

export async function fetchEtcSnapshot(): Promise<EtcSnapshot> {
  let token = await getSharedToken(ETC_SHARED_TOKEN_NAME);
  if (!token) throw new Error("token unavailable");

  let response = await request(token);

  // トークンが再発行されていたら、キャッシュを捨てて1回だけ取り直す。
  if (response.status === 401) {
    forgetSharedToken(ETC_SHARED_TOKEN_NAME);
    token = await getSharedToken(ETC_SHARED_TOKEN_NAME);
    if (!token) throw new Error("token unavailable");
    response = await request(token);
  }

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  return parseEtcSnapshot(await response.json());
}
