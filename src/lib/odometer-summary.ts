/**
 * 走行距離画面のカードに出す値（#376）。
 *
 * 今の値は estimateCurrentOdometerKm と同じ推定を使い、メンテナンスの残り距離や
 * 給油画面の総走行距離と食い違わないようにする。
 */
import {
  daysBetweenJst,
  estimateCurrentOdometerKm,
  startOfDayJst,
  type FuelOdometerSample,
  type OdometerReadingSample,
} from "@/lib/maintenance-stats";
import { formatMonthForInput } from "@/lib/vehicle-display";

/** この日数以上、総走行距離が分かる記録が無ければ「しばらく記録なし」。 */
export const ODOMETER_STALE_DAYS = 14;

export type OdometerDelta = {
  /** 差（km）。基準の値が無い・差が負のときは null（画面では「—」）。 */
  km: number | null;
  date: Date;
  odometer: number | null;
};

export type OdometerSummary = {
  currentKm: number | null;
  /** 今の値が分かった日。給油の距離から積み上げた推定なら null。 */
  currentDate: Date | null;
  daysSinceCurrent: number | null;
  isStale: boolean;
  sinceLastFuel: OdometerDelta | null;
  sinceLastReading: OdometerDelta | null;
  thisMonthKm: number | null;
};

type Point = { date: Date; odometer: number };

/** 直近の給油。同じ日に複数あれば、総走行距離が大きい方。 */
export function findLastFuel<T extends { date: Date; odometer: number | null }>(
  fuelLogs: T[],
): T | undefined {
  return [...fuelLogs].sort(
    (left, right) =>
      right.date.getTime() - left.date.getTime() ||
      (left.odometer != null && right.odometer != null
        ? right.odometer - left.odometer
        : 0),
  )[0];
}

/** 前回の給油時の総走行距離に、そこからの距離を足した値（#458）。記録は整数km。 */
export function odometerFromLastFuel(
  lastFuelOdometer: number,
  distanceKm: number,
): number {
  return Math.round(lastFuelOdometer + distanceKm);
}

function nonNegative(km: number): number | null {
  return km >= 0 ? km : null;
}

function byDayDesc(left: Point, right: Point): number {
  return (
    startOfDayJst(right.date).getTime() - startOfDayJst(left.date).getTime() ||
    right.odometer - left.odometer
  );
}

export function computeOdometerSummary(
  fuelLogs: FuelOdometerSample[],
  maintenanceLogs: Point[],
  readings: OdometerReadingSample[],
  vehicleInitialOdometer: number | null | undefined,
  now: Date = new Date(),
): OdometerSummary {
  const currentKm = estimateCurrentOdometerKm(
    fuelLogs,
    maintenanceLogs,
    vehicleInitialOdometer,
    readings,
  );

  const explicitPoints: Point[] = [
    ...fuelLogs
      .filter((log) => log.odometer != null)
      .map((log) => ({ date: log.date, odometer: log.odometer as number })),
    ...maintenanceLogs,
    ...readings,
  ].sort(byDayDesc);

  const currentDate = explicitPoints[0]?.date ?? null;
  const daysSinceCurrent = currentDate ? daysBetweenJst(currentDate, now) : null;

  const lastFuel = findLastFuel(fuelLogs);

  const sinceLastFuel: OdometerDelta | null = lastFuel
    ? {
        km:
          currentKm != null && lastFuel.odometer != null
            ? nonNegative(currentKm - lastFuel.odometer)
            : null,
        date: lastFuel.date,
        odometer: lastFuel.odometer,
      }
    : null;

  const [latestReading, previousReading] = [...readings].sort(byDayDesc);

  const sinceLastReading: OdometerDelta | null =
    latestReading && previousReading
      ? {
          km: nonNegative(latestReading.odometer - previousReading.odometer),
          date: previousReading.date,
          odometer: previousReading.odometer,
        }
      : null;

  // 今月の走行は、先月までで最後に分かった値からの差。
  const thisMonth = formatMonthForInput(now);
  const beforeThisMonth = explicitPoints.find(
    (point) => formatMonthForInput(point.date) < thisMonth,
  );
  const thisMonthKm =
    currentKm != null && beforeThisMonth
      ? nonNegative(currentKm - beforeThisMonth.odometer)
      : null;

  return {
    currentKm,
    currentDate,
    daysSinceCurrent,
    isStale:
      currentKm != null &&
      (daysSinceCurrent == null || daysSinceCurrent >= ODOMETER_STALE_DAYS),
    sinceLastFuel,
    sinceLastReading,
    thisMonthKm,
  };
}
