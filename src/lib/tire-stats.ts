/**
 * タイヤごとの走行距離の集計（#375）。
 *
 * タイヤ自体は走行距離を持たない。メンテナンス記録の「装着したタイヤ」（tireId）を付け替えの
 * 区切りとして、次の付け替えまで（装着中なら今まで）の距離をそのタイヤに数える。
 */

export type TireRecord = {
  id: string;
  name: string;
  lifeKm: number | null;
  initialKm: number;
  isRetired: boolean;
};

export type TireUsage = TireRecord & {
  /** 登録前の距離を含む合計。 */
  totalKm: number;
  /** 目安まであと何km。超過は負。目安が無ければ null。 */
  remainingKm: number | null;
  isMounted: boolean;
};

export type TireLogSample = {
  id: string;
  date: Date;
  odometer: number;
  tireId: string | null;
  createdAt: Date;
};

export type TireFuelSample = {
  date: Date;
  odometer: number | null;
  distanceKm: number;
};

export type TireChange = {
  fromTireId: string | null;
  toTireId: string;
};

type TireSwap = TireLogSample & { tireId: string };

const jstDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-04-05" の形。文字列のまま大小比較できる。 */
function jstDay(date: Date): string {
  return jstDayFormat.format(date);
}

/** 装着したタイヤがある記録を、付け替えた順に並べる。 */
function listSwaps(logs: TireLogSample[]): TireSwap[] {
  return logs
    .filter((log): log is TireSwap => log.tireId != null)
    .sort(
      (left, right) =>
        jstDay(left.date).localeCompare(jstDay(right.date)) ||
        left.odometer - right.odometer ||
        left.createdAt.getTime() - right.createdAt.getTime(),
    );
}

export function getMountedTireId(logs: TireLogSample[]): string | null {
  return listSwaps(logs).at(-1)?.tireId ?? null;
}

/** 記録ごとの「どのタイヤからどのタイヤへ」。 */
export function buildTireChangeByLogId(
  logs: TireLogSample[],
): Map<string, TireChange> {
  const changes = new Map<string, TireChange>();
  let previousTireId: string | null = null;

  for (const swap of listSwaps(logs)) {
    changes.set(swap.id, { fromTireId: previousTireId, toTireId: swap.tireId });
    previousTireId = swap.tireId;
  }

  return changes;
}

/** 走行距離だけの記録（#376）。 */
export type TireOdometerReading = {
  date: Date;
  odometer: number;
};

type OdometerEvent =
  | { kind: "point"; date: Date; odometer: number }
  | { kind: "fuel"; date: Date; odometer: number | null; distanceKm: number };

/**
 * 装着中のタイヤが、付け替え時から今どこまで走ったか（総走行距離で返す）。
 *
 * 給油記録の総走行距離は任意入力で、整備記録の値とも連動しないため、最新の1件を
 * そのまま「現在値」にはできない。付け替え時の値から以後の記録を順にたどり、
 * 総走行距離が今の値以上ならそれを採用する。これで値は付け替え時より減らない。
 *
 * 給油の走行距離は「前回の給油からの距離」なので、**直前の給油時点の値**に足す（#376）。
 * 今の値に足すと、間に走行距離の記録や整備が挟まったとき、その分を二重に数えてしまう。
 */
function computeMountedEndOdometer(
  swap: TireSwap,
  logs: TireLogSample[],
  fuelLogs: TireFuelSample[],
  readings: TireOdometerReading[],
): number {
  const swapDay = jstDay(swap.date);
  // どの記録も日付だけ（正午）で持つので、同じ日は配列の順になる。給油を先に置くのは、
  // 同じ日の後の記録（より大きい値）に押されて給油時点の値を取りこぼさないため（#391）。
  const events: OdometerEvent[] = [
    ...fuelLogs.map((fuel) => ({ kind: "fuel" as const, ...fuel })),
    ...logs
      .filter((log) => log.id !== swap.id)
      .map((log) => ({
        kind: "point" as const,
        date: log.date,
        odometer: log.odometer,
      })),
    ...readings.map((reading) => ({ kind: "point" as const, ...reading })),
  ]
    .filter((event) => jstDay(event.date) >= swapDay)
    .sort((left, right) => left.date.getTime() - right.date.getTime());

  let odometer = swap.odometer;
  // 直前の給油時点の値。付け替え前の最後の給油は分からないので、付け替え時の値から始める。
  let fuelBase = swap.odometer;

  for (const event of events) {
    if (event.odometer != null && event.odometer >= odometer) {
      odometer = event.odometer;
      if (event.kind === "fuel") fuelBase = odometer;
    } else if (event.kind === "fuel" && jstDay(event.date) > swapDay) {
      // 付け替え当日の給油の走行距離は、ほとんどが付け替え前のぶんなので足さない。
      fuelBase += event.distanceKm;
      odometer = Math.max(odometer, fuelBase);
    }
  }

  return odometer;
}

export function computeTireUsages(
  tires: TireRecord[],
  logs: TireLogSample[],
  fuelLogs: TireFuelSample[],
  readings: TireOdometerReading[] = [],
): TireUsage[] {
  const swaps = listSwaps(logs);
  const distanceByTireId = new Map<string, number>();

  swaps.forEach((swap, index) => {
    const next = swaps[index + 1];
    const end = next
      ? next.odometer
      : computeMountedEndOdometer(swap, logs, fuelLogs, readings);

    distanceByTireId.set(
      swap.tireId,
      (distanceByTireId.get(swap.tireId) ?? 0) + Math.max(0, end - swap.odometer),
    );
  });

  const mountedTireId = swaps.at(-1)?.tireId ?? null;

  return tires
    .map((tire) => {
      const totalKm = Math.round(
        tire.initialKm + (distanceByTireId.get(tire.id) ?? 0),
      );

      return {
        ...tire,
        totalKm,
        remainingKm: tire.lifeKm != null ? tire.lifeKm - totalKm : null,
        isMounted: tire.id === mountedTireId,
      };
    })
    .sort((left, right) => Number(left.isRetired) - Number(right.isRetired));
}
