import type { FuelLog } from "@prisma/client";

import { computeTotalOdometerKm } from "@/lib/fuel-types";
import { formatDateForInput } from "@/lib/vehicle-display";

export type FuelEfficiencyPoint = {
  date: Date;
  kmPerLiter: number;
  distanceKm: number;
};

export type MonthlyFuelCost = {
  monthKey: string;
  label: string;
  totalCost: number;
};

export const FUEL_CHART_ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
export const MONTHLY_FUEL_COST_INITIAL_VISIBLE = 6;

export type PriceTrendPoint = {
  date: Date;
  pricePerLiter: number;
};

export type PriceTrendByStation = {
  key: string;
  label: string;
  points: PriceTrendPoint[];
};

export type FuelDashboardStats = {
  averageEfficiency: number | null;
  latestEfficiency: number | null;
  /** 直近の燃費 − 平均燃費。燃費の記録が2回未満なら比較にならないため null */
  efficiencyDiffFromAverage: number | null;
  latestPricePerLiter: number | null;
  /** 直近の給油の単価 − その1つ前の給油の単価（店舗は区別しない） */
  priceDiffFromPrevious: number | null;
  latestFillDate: Date | null;
  /** 前回の給油からの経過日数（日本時間の暦日） */
  daysSinceLatestFill: number | null;
  totalCost: number;
  totalFuelAmount: number;
  totalOdometerKm: number | null;
  logCount: number;
  efficiencyRecordCount: number;
  efficiencyHistory: FuelEfficiencyPoint[];
  monthlyCosts: MonthlyFuelCost[];
  priceTrend: PriceTrendPoint[];
  priceTrendByStation: PriceTrendByStation[];
};

type NumericLike = number | FuelLog["distanceKm"] | FuelLog["fuelAmount"];

type FuelLogLike = {
  date: Date;
  distanceKm: NumericLike;
  odometer?: number | null;
  fuelAmount: NumericLike;
  pricePerLiter: number;
  totalCost: number;
  isFull: boolean;
  gasStationName?: string | null;
  gasStationBrands?: string | null;
  gasStationOsmId?: string | null;
  createdAt?: Date;
};

function toNumber(value: NumericLike): number {
  return Number(value);
}

type EfficiencyLog = {
  id?: string;
  date: Date;
  distanceKm: NumericLike;
  fuelAmount: NumericLike;
  isFull: boolean;
  odometer?: number | null;
  createdAt?: Date;
};

/**
 * 給油した順に並べる。同じ日の記録はオドメーター、次に登録日時で決める。
 * 登録日時を持たない記録（入力中でまだ保存していないもの）は、同じ日の最後に置く。
 */
function compareFillOrder(a: EfficiencyLog, b: EfficiencyLog): number {
  const dateDiff = a.date.getTime() - b.date.getTime();
  if (dateDiff !== 0) {
    return dateDiff;
  }

  if (a.odometer != null && b.odometer != null && a.odometer !== b.odometer) {
    return a.odometer - b.odometer;
  }

  const createdA = a.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const createdB = b.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return createdA - createdB;
}

type FillSegment<T> = {
  /** 区間を締める満タン給油の記録 */
  log: T;
  distanceKm: number;
  fuelAmount: number;
  kmPerLiter: number;
  /** 区間の始まりに満タン給油があるか。無ければ最初の記録からの合算 */
  hasPreviousFull: boolean;
  /** 区間で合算した記録の件数（締めの満タンを含む） */
  fillCount: number;
};

/**
 * 燃費の計算はここ1か所。前回の満タンより後の走行距離と給油量を合算し、
 * 次の満タン給油で「合計距離 ÷ 合計給油量」を出す。最初の満タンより前の
 * 満タンでない給油も、最初の区間に含める。
 */
function computeFillSegments<T extends EfficiencyLog>(
  logs: T[],
): FillSegment<T>[] {
  const segments: FillSegment<T>[] = [];
  let distanceKm = 0;
  let fuelAmount = 0;
  let fillCount = 0;
  let hasPreviousFull = false;

  for (const log of [...logs].sort(compareFillOrder)) {
    distanceKm += toNumber(log.distanceKm);
    fuelAmount += toNumber(log.fuelAmount);
    fillCount += 1;

    if (!log.isFull) {
      continue;
    }

    if (distanceKm > 0 && fuelAmount > 0) {
      segments.push({
        log,
        distanceKm,
        fuelAmount,
        kmPerLiter: distanceKm / fuelAmount,
        hasPreviousFull,
        fillCount,
      });
    }

    distanceKm = 0;
    fuelAmount = 0;
    fillCount = 0;
    hasPreviousFull = true;
  }

  return segments;
}

export function computeFuelEfficiencyHistory(
  logs: EfficiencyLog[],
): FuelEfficiencyPoint[] {
  return computeFillSegments(logs).map((segment) => ({
    date: segment.log.date,
    kmPerLiter: segment.kmPerLiter,
    distanceKm: segment.distanceKm,
  }));
}

/** 保存済みの記録ごとの燃費。燃費が出ない記録（満タンでないもの）はキーを持たない。 */
export function computeFuelEfficiencyByLogId(
  logs: (EfficiencyLog & { id: string })[],
): Map<string, number> {
  return new Map(
    computeFillSegments(logs).map((segment) => [
      segment.log.id,
      segment.kmPerLiter,
    ]),
  );
}

export function getMonthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Tokyo",
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";

  return `${year}-${month}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-");

  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "short",
    timeZone: "Asia/Tokyo",
  }).format(new Date(`${year}-${month}-01T12:00:00+09:00`));
}

export function computeMonthlyCosts(logs: FuelLogLike[]): MonthlyFuelCost[] {
  const totals = new Map<string, number>();

  for (const log of logs) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Asia/Tokyo",
    }).formatToParts(log.date);

    const year = parts.find((part) => part.type === "year")?.value ?? "";
    const month = parts.find((part) => part.type === "month")?.value ?? "";
    const monthKey = `${year}-${month}`;

    totals.set(monthKey, (totals.get(monthKey) ?? 0) + log.totalCost);
  }

  return [...totals.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([monthKey, totalCost]) => {
      const [year, month] = monthKey.split("-");
      const label = new Intl.DateTimeFormat("ja-JP", {
        year: "numeric",
        month: "short",
        timeZone: "Asia/Tokyo",
      }).format(new Date(`${year}-${month}-01T12:00:00+09:00`));

      return { monthKey, label, totalCost };
    });
}

export function getGasStationKey(
  log: Pick<
    FuelLogLike,
    "gasStationName" | "gasStationBrands" | "gasStationOsmId"
  >,
): string | null {
  const osmId = log.gasStationOsmId?.trim();
  if (osmId) {
    return `osm:${osmId}`;
  }

  const name = log.gasStationName?.trim();
  const brand = log.gasStationBrands?.trim();

  if (!name && !brand) {
    return null;
  }

  return `name:${name ?? ""}|brand:${brand ?? ""}`;
}

export function getGasStationLabel(
  log: Pick<FuelLogLike, "gasStationName" | "gasStationBrands">,
): string {
  const name = log.gasStationName?.trim();
  const brand = log.gasStationBrands?.trim();

  if (name && brand) {
    return `${brand} ${name}`;
  }

  if (name) {
    return name;
  }

  if (brand) {
    return brand;
  }

  return "店舗未設定";
}

export function computePriceTrend(logs: FuelLogLike[]): PriceTrendPoint[] {
  const sorted = [...logs].sort(compareFillOrder);

  return sorted.map((log) => ({
    date: log.date,
    pricePerLiter: log.pricePerLiter,
  }));
}

export function computePriceTrendsByStation(
  logs: FuelLogLike[],
): PriceTrendByStation[] {
  const grouped = new Map<string, { label: string; logs: FuelLogLike[] }>();

  for (const log of logs) {
    const key = getGasStationKey(log);

    if (!key) {
      continue;
    }

    const existing = grouped.get(key);

    if (existing) {
      existing.logs.push(log);
      continue;
    }

    grouped.set(key, {
      label: getGasStationLabel(log),
      logs: [log],
    });
  }

  return [...grouped.entries()]
    .map(([key, { label, logs: stationLogs }]) => ({
      key,
      label,
      points: computePriceTrend(stationLogs),
    }))
    .sort((left, right) => left.label.localeCompare(right.label, "ja"));
}

/**
 * 入力中の1件の燃費。`otherLogs` は同じ車両の保存済みの記録で、
 * 編集中の記録（`log.id`）が含まれていれば入力値で置き換える。
 */
export function computeFuelEfficiencyForLog(
  log: EfficiencyLog,
  otherLogs: EfficiencyLog[],
): Omit<FillSegment<EfficiencyLog>, "log"> | null {
  if (
    !log.isFull ||
    Number.isNaN(log.date.getTime()) ||
    !(toNumber(log.distanceKm) > 0) ||
    !(toNumber(log.fuelAmount) > 0)
  ) {
    return null;
  }

  const others = otherLogs.filter(
    (other) => log.id === undefined || other.id !== log.id,
  );
  const segment = computeFillSegments([...others, log]).find(
    (candidate) => candidate.log === log,
  );

  if (!segment) {
    return null;
  }

  const { kmPerLiter, distanceKm, fuelAmount, hasPreviousFull, fillCount } =
    segment;
  return { kmPerLiter, distanceKm, fuelAmount, hasPreviousFull, fillCount };
}

/** 日本時間の暦日で数えた経過日数。 */
function countCalendarDays(from: Date, to: Date): number {
  const dayMs = 24 * 60 * 60 * 1000;

  return Math.round(
    (Date.parse(formatDateForInput(to)) - Date.parse(formatDateForInput(from))) /
      dayMs,
  );
}

export function computeFuelDashboardStats(
  logs: FuelLogLike[],
  vehicleInitialOdometer?: number | null,
  now: Date = new Date(),
): FuelDashboardStats {
  const efficiencyHistory = computeFuelEfficiencyHistory(logs);
  const efficiencies = efficiencyHistory.map((point) => point.kmPerLiter);
  const averageEfficiency =
    efficiencies.length > 0
      ? efficiencies.reduce((sum, value) => sum + value, 0) / efficiencies.length
      : null;
  const latestEfficiency =
    efficiencies.length > 0 ? efficiencies[efficiencies.length - 1] : null;

  const normalizedLogs = logs.map((log) => ({
    date: log.date,
    distanceKm: toNumber(log.distanceKm),
    odometer: log.odometer ?? null,
  }));
  const [latestLog, previousLog] = [...logs].sort((a, b) =>
    compareFillOrder(b, a),
  );

  return {
    averageEfficiency,
    latestEfficiency,
    efficiencyDiffFromAverage:
      efficiencies.length > 1 &&
      latestEfficiency !== null &&
      averageEfficiency !== null
        ? latestEfficiency - averageEfficiency
        : null,
    latestPricePerLiter: latestLog?.pricePerLiter ?? null,
    priceDiffFromPrevious:
      latestLog && previousLog
        ? latestLog.pricePerLiter - previousLog.pricePerLiter
        : null,
    latestFillDate: latestLog?.date ?? null,
    daysSinceLatestFill: latestLog
      ? countCalendarDays(latestLog.date, now)
      : null,
    totalCost: logs.reduce((sum, log) => sum + log.totalCost, 0),
    totalFuelAmount: logs.reduce((sum, log) => sum + toNumber(log.fuelAmount), 0),
    totalOdometerKm: computeTotalOdometerKm(
      normalizedLogs,
      vehicleInitialOdometer,
    ),
    logCount: logs.length,
    efficiencyRecordCount: efficiencyHistory.length,
    efficiencyHistory,
    monthlyCosts: computeMonthlyCosts(logs),
    priceTrend: computePriceTrend(logs),
    priceTrendByStation: computePriceTrendsByStation(logs),
  };
}
