/**
 * 高速道路の今の渋滞・通行止・規制を、ドラとら（NEXCO東日本の交通情報サイト）の地図が使う
 * 内部の口から読む（#451）。料金を検索していないときの地図に重ねる。
 *
 * - **非公式の口で、ページの作りが変わると取れなくなる。** 読めないときは `ok: false` を返し、
 *   画面は線を出さないだけにする（地図と料金検索はそのまま使える）
 * - 線は上り・下りで左右にずらし済みで返ってくる（ドラとらの縮尺の段ごとにずらし幅が違う）
 * - 座標はミリ秒単位の経緯度で、日本測地系。世界測地系へ換算してから返す
 * - 取得は全国を1回で、縮尺の段ごとに5分キャッシュする。保存はしない
 */

import type { LatLon } from "@/lib/etc/route-path";

export const TRAFFIC_URL = "https://www.drivetraffic.jp/cgi/traffic_offsetline_info";
/** ドラとらの縮尺の段。細かい段ほど線の点が多い（全国で約10KB・50KB・110KB）。 */
export const TRAFFIC_TIERS = [5, 8, 11] as const;
export type TrafficTier = (typeof TRAFFIC_TIERS)[number];

export type TrafficKind = "jam" | "closed" | "restricted";
export type TrafficLine = { kind: TrafficKind; path: LatLon[] };
export type TrafficResult =
  | { ok: true; updatedAt: string; lines: TrafficLine[] }
  | { ok: false };

const CACHE_MS = 5 * 60_000;
/** 失敗はすぐ取り直さない（ドラとらへ同じ要求を繰り返さない）。 */
const FAILURE_CACHE_MS = 60_000;
const FETCH_TIMEOUT_MS = 15_000;

/** 地図（Leaflet）の縮尺に合うドラとらの段。 */
export function trafficTierFor(zoom: number): TrafficTier {
  if (zoom < 8) return 5;
  if (zoom < 11) return 8;
  return 11;
}

/** ドラとらの規制の種別コード → 画面の分類。知らないコード（調整中など）は出さない。 */
function kindOf(code: string): TrafficKind | null {
  if (code === "65535") return "jam";
  if (code === "21000" || code === "23000") return "closed";
  // 24xxx は車線規制など、27xxx はチェーン・冬用タイヤ規制
  if (/^2[47]\d{3}$/.test(code)) return "restricted";
  return null;
}

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** 日本測地系 → 世界測地系（国内で数m程度の誤差の近似式）。 */
export function tokyoToWgs(lat: number, lon: number): LatLon {
  return [
    round(lat - 0.00010695 * lat + 0.000017464 * lon + 0.0046017),
    round(lon - 0.000046038 * lat - 0.000083043 * lon + 0.01004),
  ];
}

/** "経度ms,緯度ms,経度ms,緯度ms,…" を世界測地系の点の列にする。読めなければ null。 */
function parseVline(vline: unknown): LatLon[] | null {
  if (typeof vline !== "string") return null;
  const values = vline.split(",").map(Number);
  if (values.length < 4 || values.length % 2 !== 0 || values.some((v) => !Number.isFinite(v))) {
    return null;
  }
  const path: LatLon[] = [];
  for (let i = 0; i < values.length; i += 2) {
    const point = tokyoToWgs(values[i + 1] / 3_600_000, values[i] / 3_600_000);
    const last = path.at(-1);
    if (!last || last[0] !== point[0] || last[1] !== point[1]) path.push(point);
  }
  return path.length > 1 ? path : null;
}

/** "202612192204" → "2026-12-19T22:04"（日本時間）。 */
function parseUpdatedAt(value: unknown): string | null {
  const match = typeof value === "string" ? value.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/) : null;
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}` : null;
}

/**
 * 応答の本文を読む。存在しない縮尺などでも 200 が返るので、成否は本文の `return_code` で決める。
 */
export function parseTrafficResponse(body: unknown): TrafficResult {
  if (!body || typeof body !== "object") return { ok: false };
  const { header, data } = body as { header?: Record<string, unknown>; data?: unknown };
  if (header?.return_code !== "0000" || !data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false };
  }
  const updatedAt = parseUpdatedAt(header.date_time);
  if (!updatedAt) return { ok: false };

  const lines: TrafficLine[] = [];
  for (const [code, rows] of Object.entries(data)) {
    const kind = kindOf(code);
    if (!kind || !Array.isArray(rows)) continue;
    for (const row of rows) {
      const path = parseVline((row as { vline?: unknown } | null)?.vline);
      if (path) lines.push({ kind, path });
    }
  }
  return { ok: true, updatedAt, lines };
}

async function fetchTraffic(tier: TrafficTier): Promise<TrafficResult> {
  try {
    const response = await fetch(`${TRAFFIC_URL}?kind=realtime&zoom=${tier}`, {
      cache: "no-store",
      // Referer と X-Requested-With が無いと 403 になる（Cookie・CSRF トークンは要らない）
      headers: {
        Accept: "application/json",
        Referer: "https://www.drivetraffic.jp/",
        "X-Requested-With": "XMLHttpRequest",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false };
    return parseTrafficResponse(await response.json());
  } catch {
    return { ok: false };
  }
}

const cache = new Map<TrafficTier, { at: number; result: Promise<TrafficResult> }>();

/** 段ごとに5分キャッシュし、同時の要求は1本にまとめる。 */
export async function getTrafficLines(tier: TrafficTier, now = Date.now()): Promise<TrafficResult> {
  const cached = cache.get(tier);
  if (cached && now - cached.at < CACHE_MS) {
    const result = await cached.result;
    if (result.ok || now - cached.at < FAILURE_CACHE_MS) return result;
  }
  const entry = { at: now, result: fetchTraffic(tier) };
  cache.set(tier, entry);
  return entry.result;
}
