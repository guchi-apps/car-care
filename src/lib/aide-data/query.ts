import { SOURCES, type CatalogParam, type SourceName } from "@/lib/aide-data/catalog";
import type { MaintenanceCategoryRecord } from "@/lib/maintenance-category-types";
import {
  computeMaintenanceSchedule,
  estimateCurrentOdometerKm,
} from "@/lib/maintenance-stats";
import type { MaintenanceLogClientRecord } from "@/lib/maintenance-types";
import { formatDateForInput, formatFuelType } from "@/lib/vehicle-display";

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;

export type AideVehicle = {
  name: string;
  manufacturer: string | null;
  modelName: string | null;
  fuelType: Parameters<typeof formatFuelType>[0];
  inspectionExpiry: Date | null;
  firstRegistrationDate: Date | null;
  initialOdometer: number | null;
  isActive: boolean;
  fuelLogs: {
    date: Date;
    distanceKm: number;
    odometer: number | null;
    fuelAmount: number;
    pricePerLiter: number;
    totalCost: number;
    isFull: boolean;
  }[];
  maintenanceLogs: MaintenanceLogClientRecord[];
  /** 走行距離だけの記録（#376）。推定走行距離に混ぜるだけで、一覧としては出さない。 */
  odometerReadings: { date: Date; odometer: number }[];
};

export type AideData = {
  vehicles: AideVehicle[];
  categories: MaintenanceCategoryRecord[];
};

type Params = {
  active?: boolean;
  vehicle?: string;
  category?: string;
  from?: string;
  to?: string;
};

export type QueryRequest = { source: SourceName; params: Params; limit: number };

export type ParsedQuery =
  | { ok: true; request: QueryRequest }
  | { ok: false; status: 400 | 404; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesType(value: unknown, type: CatalogParam["type"]): boolean {
  if (type === "boolean") return typeof value === "boolean";
  if (typeof value !== "string") return false;
  return type === "date" ? /^\d{4}-\d{2}-\d{2}$/.test(value) : true;
}

/** 取得の本文を目録と照らす。AIDE 側でも確かめているが、こちらでも受け付けない。 */
export function parseQuery(body: unknown): ParsedQuery {
  const bad = (error: string): ParsedQuery => ({ ok: false, status: 400, error });

  if (!isRecord(body) || typeof body.source !== "string") {
    return bad("source を指定してください");
  }

  const source = SOURCES.find((candidate) => candidate.name === body.source);
  if (!source) {
    return { ok: false, status: 404, error: "目録に無い情報です" };
  }

  const params = body.params ?? {};
  if (!isRecord(params)) return bad("params はオブジェクトで指定してください");

  const known: readonly CatalogParam[] = source.params;
  for (const [key, value] of Object.entries(params)) {
    const param = known.find((candidate) => candidate.name === key);
    if (!param) return bad("目録に無い条件があります");
    if (!matchesType(value, param.type)) return bad(`条件 ${key} の型が違います`);
  }

  const limit = body.limit ?? DEFAULT_LIMIT;
  if (
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIMIT
  ) {
    return bad(`limit は1〜${MAX_LIMIT}で指定してください`);
  }

  return {
    ok: true,
    request: { source: source.name, params: params as Params, limit },
  };
}

function formatDate(date: Date | null): string | null {
  return date ? formatDateForInput(date) : null;
}

function includesText(value: string, part: string | undefined): boolean {
  return part === undefined || value.toLowerCase().includes(part.trim().toLowerCase());
}

function inPeriod(date: Date, { from, to }: Params): boolean {
  const day = formatDateForInput(date);
  return (from === undefined || day >= from) && (to === undefined || day <= to);
}

function byNewest(a: { date: Date }, b: { date: Date }): number {
  return b.date.getTime() - a.date.getTime();
}

function vehicleItems({ vehicles }: AideData, params: Params) {
  return vehicles
    .filter((v) => params.active === undefined || v.isActive === params.active)
    .map((v) => ({
      name: v.name,
      manufacturer: v.manufacturer,
      modelName: v.modelName,
      fuelType: formatFuelType(v.fuelType),
      inspectionExpiry: formatDate(v.inspectionExpiry),
      firstRegistrationDate: formatDate(v.firstRegistrationDate),
      odometerKm: estimateCurrentOdometerKm(
        v.fuelLogs,
        v.maintenanceLogs,
        v.initialOdometer,
        v.odometerReadings,
      ),
      active: v.isActive,
    }));
}

function maintenanceLogItems({ vehicles }: AideData, params: Params) {
  return vehicles
    .filter((v) => includesText(v.name, params.vehicle))
    .flatMap((v) => v.maintenanceLogs.map((log) => ({ vehicle: v.name, log })))
    .filter(
      ({ log }) =>
        includesText(log.categoryName, params.category) && inPeriod(log.date, params),
    )
    .sort((a, b) => byNewest(a.log, b.log))
    .map(({ vehicle, log }) => ({
      date: formatDateForInput(log.date),
      vehicle,
      category: log.categoryName,
      odometerKm: log.odometer,
      costYen: log.cost,
      notes: log.notes,
    }));
}

function maintenanceScheduleItems(
  { vehicles, categories }: AideData,
  params: Params,
  now: Date,
) {
  const items = vehicles
    .filter((v) => v.isActive && includesText(v.name, params.vehicle))
    .flatMap((v) => {
      const odometer = estimateCurrentOdometerKm(
        v.fuelLogs,
        v.maintenanceLogs,
        v.initialOdometer,
        v.odometerReadings,
      );

      return computeMaintenanceSchedule(categories, v.maintenanceLogs, odometer, now).map(
        (item) => ({
          vehicle: v.name,
          category: item.categoryName,
          intervalKm: item.intervalKm,
          intervalDays: item.intervalDays,
          lastDate: item.lastLogDate ? formatDateForInput(new Date(item.lastLogDate)) : null,
          lastOdometerKm: item.lastLogOdometer,
          remainingKm: item.remainingKm,
          remainingDays: item.remainingDays,
          overdue: item.isOverdueKm || item.isOverdueDays,
        }),
      );
    });

  // 超過 → 残り日数の少ない順（日数の間隔が無いものは後ろ）→ 残り距離の少ない順
  const rank = (value: number | null) => value ?? Number.MAX_SAFE_INTEGER;
  return items.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      rank(a.remainingDays) - rank(b.remainingDays) ||
      rank(a.remainingKm) - rank(b.remainingKm),
  );
}

function fuelLogItems({ vehicles }: AideData, params: Params) {
  return vehicles
    .filter((v) => includesText(v.name, params.vehicle))
    .flatMap((v) => v.fuelLogs.map((log) => ({ vehicle: v.name, log })))
    .filter(({ log }) => inPeriod(log.date, params))
    .sort((a, b) => byNewest(a.log, b.log))
    .map(({ vehicle, log }) => ({
      date: formatDateForInput(log.date),
      vehicle,
      distanceKm: log.distanceKm,
      odometerKm: log.odometer,
      fuelAmountL: log.fuelAmount,
      pricePerLiterYen: log.pricePerLiter,
      totalCostYen: log.totalCost,
      full: log.isFull,
    }));
}

export function runQuery(
  data: AideData,
  { source, params, limit }: QueryRequest,
  now: Date = new Date(),
): { items: Record<string, unknown>[]; hasMore: boolean } {
  const builders: Record<SourceName, () => Record<string, unknown>[]> = {
    vehicles: () => vehicleItems(data, params),
    maintenance_logs: () => maintenanceLogItems(data, params),
    maintenance_schedule: () => maintenanceScheduleItems(data, params, now),
    fuel_logs: () => fuelLogItems(data, params),
  };
  const items = builders[source]();

  return { items: items.slice(0, limit), hasMore: items.length > limit };
}
