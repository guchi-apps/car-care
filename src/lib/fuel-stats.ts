import type { FuelLog } from "@prisma/client";

import {
  computeDistanceSinceRegistration,
  computeTotalOdometerKm,
} from "@/lib/fuel-types";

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

export type MonthlyDistance = {
  monthKey: string;
  label: string;
  distanceKm: number;
  previousYearDistanceKm: number | null;
};

export type MonthlyDistanceTotal = {
  monthKey: string;
  distanceKm: number;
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
  totalCost: number;
  totalFuelAmount: number;
  totalDistanceKm: number;
  totalOdometerKm: number | null;
  logCount: number;
  efficiencyRecordCount: number;
  efficiencyHistory: FuelEfficiencyPoint[];
  monthlyCosts: MonthlyFuelCost[];
  monthlyDistanceTotals: MonthlyDistanceTotal[];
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
};

function toNumber(value: NumericLike): number {
  return Number(value);
}

function sortLogsAsc(logs: FuelLogLike[]): FuelLogLike[] {
  return [...logs].sort((a, b) => {
    const dateDiff = a.date.getTime() - b.date.getTime();
    if (dateDiff !== 0) {
      return dateDiff;
    }

    return toNumber(a.distanceKm) - toNumber(b.distanceKm);
  });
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

  for (const log of [...logs].sort(compareFillOrder)) {
    distanceKm += toNumber(log.distanceKm);
    fuelAmount += toNumber(log.fuelAmount);

    if (!log.isFull) {
      continue;
    }

    if (distanceKm > 0 && fuelAmount > 0) {
      segments.push({
        log,
        distanceKm,
        fuelAmount,
        kmPerLiter: distanceKm / fuelAmount,
      });
    }

    distanceKm = 0;
    fuelAmount = 0;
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

function previousYearMonthKey(monthKey: string): string {
  const [year, month] = monthKey.split("-");

  return `${Number(year) - 1}-${month}`;
}

export function computeMonthlyDistanceTotals(
  logs: FuelLogLike[],
): Map<string, number> {
  const totals = new Map<string, number>();

  for (const log of logs) {
    const monthKey = getMonthKey(log.date);
    totals.set(monthKey, (totals.get(monthKey) ?? 0) + toNumber(log.distanceKm));
  }

  return totals;
}

export function getMonthlyDistanceYears(totals: Map<string, number>): number[] {
  const currentYear = Number(getMonthKey(new Date()).split("-")[0]);

  if (totals.size === 0) {
    return [currentYear];
  }

  const years = [...totals.keys()].map((key) => Number(key.split("-")[0]));
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years, currentYear);
  const result: number[] = [];

  for (let year = maxYear; year >= minYear; year -= 1) {
    result.push(year);
  }

  return result;
}

export function buildMonthlyDistancesForYear(
  totals: Map<string, number>,
  year: number,
): MonthlyDistance[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      distanceKm: totals.get(monthKey) ?? 0,
      previousYearDistanceKm: totals.has(previousYearMonthKey(monthKey))
        ? (totals.get(previousYearMonthKey(monthKey)) ?? 0)
        : null,
    };
  });
}

export function serializeMonthlyDistanceTotals(
  totals: Map<string, number>,
): MonthlyDistanceTotal[] {
  return [...totals.entries()]
    .map(([monthKey, distanceKm]) => ({ monthKey, distanceKm }))
    .sort((left, right) => left.monthKey.localeCompare(right.monthKey));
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
  const sorted = sortLogsAsc(logs);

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
): { kmPerLiter: number; distanceKm: number; fuelAmount: number } | null {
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

  const { kmPerLiter, distanceKm, fuelAmount } = segment;
  return { kmPerLiter, distanceKm, fuelAmount };
}

export function computeFuelDashboardStats(
  logs: FuelLogLike[],
  vehicleInitialOdometer?: number | null,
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
  const monthlyDistanceTotals = computeMonthlyDistanceTotals(logs);

  return {
    averageEfficiency,
    latestEfficiency,
    totalCost: logs.reduce((sum, log) => sum + log.totalCost, 0),
    totalFuelAmount: logs.reduce((sum, log) => sum + toNumber(log.fuelAmount), 0),
    totalDistanceKm: computeDistanceSinceRegistration(normalizedLogs),
    totalOdometerKm: computeTotalOdometerKm(
      normalizedLogs,
      vehicleInitialOdometer,
    ),
    logCount: logs.length,
    efficiencyRecordCount: efficiencyHistory.length,
    efficiencyHistory,
    monthlyCosts: computeMonthlyCosts(logs),
    monthlyDistanceTotals: serializeMonthlyDistanceTotals(monthlyDistanceTotals),
    priceTrend: computePriceTrend(logs),
    priceTrendByStation: computePriceTrendsByStation(logs),
  };
}
