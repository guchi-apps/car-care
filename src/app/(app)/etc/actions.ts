"use server";

import { getCurrentUser } from "@/lib/auth-user";
import { buildDriveplazaUrl, ETC_CAR_TYPES, type EtcCarType } from "@/lib/etc/fare";
import { parseFareResult, type FareResult } from "@/lib/etc/fare-result";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { getTrafficLines, TRAFFIC_TIERS, type TrafficResult, type TrafficTier } from "@/lib/etc/traffic";

const FETCH_TIMEOUT_MS = 15_000;
const NAME_MAX_LENGTH = 60;

const isName = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= NAME_MAX_LENGTH;

/**
 * ドラぷらの料金検索を1回だけ取得して読み取る（#437）。結果は保存しない。
 * 区間と日時は行動範囲が分かるので、ログに出さない。
 */
export async function searchEtcFare(input: {
  from: string;
  to: string;
  departAt: string;
  carType: EtcCarType;
}): Promise<FareResult> {
  const user = await getCurrentUser();
  if (!user || !(await isEtcAvailableFor(user.email))) {
    return { ok: false, message: "料金を検索できません。" };
  }

  const { from, to, departAt, carType } = input;
  if (
    !isName(from) ||
    !isName(to) ||
    typeof departAt !== "string" ||
    !ETC_CAR_TYPES.some((type) => type.value === carType)
  ) {
    return { ok: false, message: "検索条件を確認してください。" };
  }

  // 送り先はドラぷらに固定し、入力はクエリの値にしか使わない
  const url = buildDriveplazaUrl({ from, to, departAt, carType });

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(String(response.status));
    return parseFareResult(await response.text());
  } catch {
    return {
      ok: false,
      message: "ドラぷらに接続できませんでした。時間をおいて試してください。",
    };
  }
}

/**
 * 高速道路の今の渋滞・通行止・規制の線（#451）。ドラとらから全国分を取り、5分キャッシュする。
 * 読めないときは `ok: false` で、画面は線を出さないだけにする。
 */
export async function getEtcTraffic(tier: TrafficTier): Promise<TrafficResult> {
  const user = await getCurrentUser();
  if (!user || !(await isEtcAvailableFor(user.email))) return { ok: false };
  if (!TRAFFIC_TIERS.includes(tier)) return { ok: false };
  return getTrafficLines(tier);
}
