/**
 * ETC の利用明細の表示用の取得と集計（#389）。
 *
 * 区間・日付から行動範囲が分かるため、ここで作った値は画面（ログイン中の本人）にだけ出し、
 * 秘書向けの読み取りAPI・ログには渡さない。
 */

import { formatMonthLabel, getMonthKey } from "@/lib/fuel-stats";
import { prisma } from "@/lib/prisma";

export type EtcUsageRow = {
  date: Date;
  amount: number;
  section: string;
};

export type EtcMonthlyAmount = {
  monthKey: string;
  label: string;
  amount: number;
};

export type EtcSectionSummary = {
  section: string;
  count: number;
  total: number;
};

export type EtcUsageSummary = {
  /** 直近12か月（古い月から。利用が無い月は 0）。 */
  monthly: EtcMonthlyAmount[];
  /** 今月の利用額。 */
  currentMonthAmount: number;
  topSections: EtcSectionSummary[];
  /** 新しい順。 */
  recent: EtcUsageRow[];
  totalCount: number;
};

export const ETC_MONTHS_SHOWN = 12;
export const ETC_TOP_SECTIONS = 5;
export const ETC_RECENT_LIMIT = 20;

/** 区間が空の明細をまとめる名前。 */
export const ETC_UNKNOWN_SECTION = "（区間不明）";

/** 本人の全車両に取り込み済みの明細。他人の車両は読まない。 */
export async function listEtcUsagesForUser(userId: string): Promise<EtcUsageRow[]> {
  return prisma.etcUsage.findMany({
    where: { vehicle: { userId } },
    select: { date: true, amount: true, section: true },
    orderBy: [{ date: "desc" }, { zaimMoneyId: "desc" }],
  });
}

/** 指定の車両に取り込み済みの明細の、月ごとの合計（月別費用の「高速料金」用）。 */
export async function sumEtcAmountsByMonthForVehicle(
  userId: string,
  vehicleId: string,
): Promise<{ date: Date; cost: number }[]> {
  const rows = await prisma.etcUsage.findMany({
    where: { vehicleId, vehicle: { userId } },
    select: { date: true, amount: true },
  });

  return rows.map((row) => ({ date: row.date, cost: row.amount }));
}

function previousMonthKey(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);

  return month <= 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function buildEtcUsageSummary(
  usages: EtcUsageRow[],
  today: Date = new Date(),
): EtcUsageSummary {
  const currentKey = getMonthKey(today);
  const monthKeys: string[] = [currentKey];
  while (monthKeys.length < ETC_MONTHS_SHOWN) {
    monthKeys.unshift(previousMonthKey(monthKeys[0]));
  }

  const monthTotals = new Map<string, number>();
  const sectionTotals = new Map<string, EtcSectionSummary>();

  for (const usage of usages) {
    const key = getMonthKey(usage.date);
    monthTotals.set(key, (monthTotals.get(key) ?? 0) + usage.amount);

    const section = usage.section.trim() || ETC_UNKNOWN_SECTION;
    const entry = sectionTotals.get(section) ?? { section, count: 0, total: 0 };
    entry.count += 1;
    entry.total += usage.amount;
    sectionTotals.set(section, entry);
  }

  const topSections = [...sectionTotals.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.total - a.total ||
        a.section.localeCompare(b.section, "ja"),
    )
    .slice(0, ETC_TOP_SECTIONS);

  const recent = [...usages]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, ETC_RECENT_LIMIT);

  return {
    monthly: monthKeys.map((monthKey) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      amount: monthTotals.get(monthKey) ?? 0,
    })),
    currentMonthAmount: monthTotals.get(currentKey) ?? 0,
    topSections,
    recent,
    totalCount: usages.length,
  };
}
