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

/**
 * 装着中のタイヤが、付け替え時から今どこまで走ったか（総走行距離で返す）。
 *
 * 給油記録の総走行距離は任意入力で、整備記録の値とも連動しないため、最新の1件を
 * そのまま「現在値」にはできない。付け替え時の値から以後の記録を順にたどり、
 * 総走行距離が今の値以上ならそれを採用し、そうでない給油は走行距離を足す。
 * これで値は付け替え時より減らない。
 */
function computeMountedEndOdometer(
  swap: TireSwap,
  logs: TireLogSample[],
  fuelLogs: TireFuelSample[],
): number {
  const swapDay = jstDay(swap.date);
  const events = [
    ...logs
      .filter((log) => log.id !== swap.id)
      .map((log) => ({ date: log.date, odometer: log.odometer, distanceKm: 0 })),
    ...fuelLogs,
  ]
    .filter((event) => jstDay(event.date) >= swapDay)
    .sort((left, right) => left.date.getTime() - right.date.getTime());

  let odometer = swap.odometer;

  for (const event of events) {
    if (event.odometer != null && event.odometer >= odometer) {
      odometer = event.odometer;
    } else if (jstDay(event.date) > swapDay) {
      // 付け替え当日の給油の走行距離は、ほとんどが付け替え前のぶんなので足さない。
      odometer += event.distanceKm;
    }
  }

  return odometer;
}

export function computeTireUsages(
  tires: TireRecord[],
  logs: TireLogSample[],
  fuelLogs: TireFuelSample[],
): TireUsage[] {
  const swaps = listSwaps(logs);
  const distanceByTireId = new Map<string, number>();

  swaps.forEach((swap, index) => {
    const next = swaps[index + 1];
    const end = next
      ? next.odometer
      : computeMountedEndOdometer(swap, logs, fuelLogs);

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
