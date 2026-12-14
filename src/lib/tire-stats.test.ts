import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildTireChangeByLogId,
  computeTireUsages,
  type TireLogSample,
  type TireRecord,
} from "./tire-stats";

const day = (value: string) => new Date(`${value}T12:00:00+09:00`);

const tire = (id: string, extra: Partial<TireRecord> = {}): TireRecord => ({
  id,
  name: id,
  lifeKm: null,
  initialKm: 0,
  isRetired: false,
  ...extra,
});

const log = (
  id: string,
  date: string,
  odometer: number,
  tireId: string | null = null,
): TireLogSample => ({
  id,
  date: day(date),
  odometer,
  tireId,
  createdAt: day(date),
});

const kmById = (usages: ReturnType<typeof computeTireUsages>) =>
  Object.fromEntries(usages.map((usage) => [usage.id, usage.totalKm]));

describe("computeTireUsages", () => {
  it("付け替えの間の距離と、登録前の距離を足す", () => {
    const usages = computeTireUsages(
      [tire("summer", { initialKm: 1000, lifeKm: 5000 }), tire("winter")],
      [
        log("1", "2026-04-01", 10_000, "summer"),
        log("2", "2026-11-01", 14_000, "winter"),
        log("3", "2027-04-01", 17_000, "summer"),
        log("4", "2027-05-01", 17_500),
      ],
      [],
    );

    assert.deepEqual(kmById(usages), { summer: 5500, winter: 3000 });
    assert.equal(usages[0]?.remainingKm, -500);
    assert.equal(usages[0]?.isMounted, true);
  });

  it("給油の総走行距離が付け替えの値より小さいときは、走行距離を足す", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [{ date: day("2026-11-10"), odometer: 9_900, distanceKm: 400 }],
    );

    assert.equal(usages[0]?.totalKm, 400);
  });

  it("給油に総走行距離が無くても、走行距離を足す", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [
        { date: day("2026-11-01"), odometer: null, distanceKm: 300 },
        { date: day("2026-11-10"), odometer: null, distanceKm: 400 },
      ],
    );

    assert.equal(usages[0]?.totalKm, 400);
  });

  it("総走行距離が入っていれば、走行距離は重ねて足さない", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [
        log("1", "2026-11-01", 10_000, "winter"),
        log("2", "2026-11-10", 10_500),
      ],
      [{ date: day("2026-11-10"), odometer: 10_500, distanceKm: 600 }],
    );

    assert.equal(usages[0]?.totalKm, 500);
  });

  it("走行距離の記録があれば、それを装着中のタイヤの今の値にする", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [],
      [{ date: day("2026-11-20"), odometer: 10_800 }],
    );

    assert.equal(usages[0]?.totalKm, 800);
  });

  it("記録の後の給油は、前回の給油からの距離を記録の値へ重ねて足さない", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [{ date: day("2026-11-10"), odometer: 10_250, distanceKm: 350 }],
      [{ date: day("2026-11-05"), odometer: 10_300 }],
    );

    assert.equal(usages[0]?.totalKm, 350);
  });

  it("総走行距離の無い給油は、直前の給油時点の値に足す", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [
        { date: day("2026-11-10"), odometer: null, distanceKm: 400 },
        { date: day("2026-11-20"), odometer: null, distanceKm: 500 },
      ],
      [{ date: day("2026-11-15"), odometer: 10_600 }],
    );

    assert.equal(usages[0]?.totalKm, 900);
  });

  it("整備・走行距離の記録・給油が混在しても、給油の距離は直前の給油時点の値に足す", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [
        log("1", "2026-11-01", 10_000, "winter"),
        log("2", "2026-11-15", 10_700),
      ],
      [
        { date: day("2026-11-10"), odometer: 10_400, distanceKm: 400 },
        { date: day("2026-11-20"), odometer: null, distanceKm: 500 },
      ],
      [{ date: day("2026-11-18"), odometer: 10_800 }],
    );

    // 直前の給油時点 10,400 + 500。走行距離の記録 10,800 には重ねない。
    assert.equal(usages[0]?.totalKm, 900);
  });

  it("付け替えより前の給油・記録は、値が大きくても数えない", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [
        log("0", "2026-10-01", 19_000),
        log("1", "2026-11-01", 10_000, "winter"),
      ],
      [{ date: day("2026-10-20"), odometer: null, distanceKm: 800 }],
      [{ date: day("2026-10-31"), odometer: 20_000 }],
    );

    assert.equal(usages[0]?.totalKm, 0);
  });

  it("後の日付の小さい値では、距離は減らない", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [
        log("1", "2026-11-01", 10_000, "winter"),
        log("2", "2026-11-20", 10_100),
      ],
      [],
      [{ date: day("2026-11-10"), odometer: 10_600 }],
    );

    assert.equal(usages[0]?.totalKm, 600);
  });

  it("付け替え当日の給油に総走行距離があれば、次の給油はその値に足す", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [
        { date: day("2026-11-01"), odometer: 10_050, distanceKm: 300 },
        { date: day("2026-11-10"), odometer: null, distanceKm: 400 },
      ],
    );

    assert.equal(usages[0]?.totalKm, 450);
  });

  it("同じ日の給油と走行距離の記録は、給油の後に記録したものとして扱う", () => {
    const usages = computeTireUsages(
      [tire("winter")],
      [log("1", "2026-11-01", 10_000, "winter")],
      [
        { date: day("2026-11-10"), odometer: 10_250, distanceKm: 350 },
        { date: day("2026-11-20"), odometer: null, distanceKm: 400 },
      ],
      [{ date: day("2026-11-10"), odometer: 10_300 }],
    );

    // 給油時点の 10,250 + 400。
    assert.equal(usages[0]?.totalKm, 650);
  });

  it("外したタイヤの距離は、付け替えの値で区切り、後の記録を含めない", () => {
    const usages = computeTireUsages(
      [tire("summer"), tire("winter")],
      [
        log("1", "2026-04-01", 10_000, "summer"),
        log("2", "2026-11-01", 14_000, "winter"),
      ],
      [{ date: day("2026-11-10"), odometer: null, distanceKm: 300 }],
      [{ date: day("2026-11-20"), odometer: 14_500 }],
    );

    assert.deepEqual(kmById(usages), { summer: 4000, winter: 500 });
  });

  it("付け替えの記録が無ければ登録前の距離だけ", () => {
    const usages = computeTireUsages(
      [tire("summer", { initialKm: 200 })],
      [log("1", "2026-04-01", 10_000)],
      [{ date: day("2026-05-01"), odometer: 11_000, distanceKm: 500 }],
    );

    assert.equal(usages[0]?.totalKm, 200);
    assert.equal(usages[0]?.isMounted, false);
  });
});

describe("buildTireChangeByLogId", () => {
  it("前の記録から外したタイヤを引く", () => {
    const changes = buildTireChangeByLogId([
      log("2", "2026-11-01", 14_000, "winter"),
      log("1", "2026-04-01", 10_000, "summer"),
    ]);

    assert.deepEqual(changes.get("1"), { fromTireId: null, toTireId: "summer" });
    assert.deepEqual(changes.get("2"), {
      fromTireId: "summer",
      toTireId: "winter",
    });
  });
});
