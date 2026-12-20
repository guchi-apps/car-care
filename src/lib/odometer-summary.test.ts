import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  computeOdometerSummary,
  findLastFuel,
  odometerFromLastFuel,
} from "./odometer-summary";

const day = (value: string) => new Date(`${value}T12:00:00+09:00`);
const now = day("2026-12-14");

describe("computeOdometerSummary", () => {
  it("走行距離の記録を今の値にし、前回の給油・前回の記録・今月の差を出す", () => {
    const summary = computeOdometerSummary(
      [
        { date: day("2026-11-20"), odometer: 47_500, distanceKm: 400 },
        { date: day("2026-12-02"), odometer: 47_918, distanceKm: 418 },
      ],
      [],
      [
        { date: day("2026-12-03"), odometer: 48_044 },
        { date: day("2026-12-10"), odometer: 48_230 },
      ],
      null,
      now,
    );

    assert.equal(summary.currentKm, 48_230);
    assert.equal(summary.daysSinceCurrent, 4);
    assert.equal(summary.isStale, false);
    assert.equal(summary.sinceLastFuel?.km, 312);
    assert.equal(summary.sinceLastReading?.km, 186);
    assert.equal(summary.thisMonthKm, 730);
  });

  it("同じ日に給油と記録があれば、大きい方を今の値にする", () => {
    const summary = computeOdometerSummary(
      [{ date: day("2026-12-10"), odometer: 48_000, distanceKm: 400 }],
      [{ date: day("2026-12-10"), odometer: 47_990 }],
      [{ date: day("2026-12-10"), odometer: 48_050 }],
      null,
      now,
    );

    assert.equal(summary.currentKm, 48_050);
    assert.equal(summary.sinceLastFuel?.km, 50);
  });

  it("直近の給油に総走行距離が無い・差が負なら、前回の給油からは出さない", () => {
    const noOdometer = computeOdometerSummary(
      [{ date: day("2026-12-12"), odometer: null, distanceKm: 300 }],
      [],
      [{ date: day("2026-12-01"), odometer: 48_000 }],
      null,
      now,
    );
    assert.equal(noOdometer.sinceLastFuel?.km, null);

    const negative = computeOdometerSummary(
      [{ date: day("2026-12-01"), odometer: 48_500, distanceKm: 300 }],
      [],
      [{ date: day("2026-12-05"), odometer: 48_100 }],
      null,
      now,
    );
    assert.equal(negative.currentKm, 48_100);
    assert.equal(negative.sinceLastFuel?.km, null);
  });

  it("2週間以上記録が無ければ、しばらく記録なしにする", () => {
    const summary = computeOdometerSummary(
      [],
      [],
      [{ date: day("2026-11-30"), odometer: 48_000 }],
      null,
      now,
    );

    assert.equal(summary.isStale, true);
    assert.equal(summary.sinceLastFuel, null);
    assert.equal(summary.sinceLastReading, null);
    assert.equal(summary.thisMonthKm, 0);
  });

  it("記録が何も無ければ値は無く、しばらく記録なしにもしない", () => {
    const summary = computeOdometerSummary([], [], [], null, now);

    assert.equal(summary.currentKm, null);
    assert.equal(summary.isStale, false);
  });
});

describe("前回の給油からの距離での記録（#458）", () => {
  it("直近の給油を選び、同じ日なら総走行距離が大きい方にする", () => {
    const last = findLastFuel([
      { date: day("2026-12-01"), odometer: 47_000 },
      { date: day("2026-12-10"), odometer: 47_600 },
      { date: day("2026-12-10"), odometer: 47_900 },
    ]);

    assert.equal(last?.odometer, 47_900);
  });

  it("給油時の値に距離を足して整数kmへ四捨五入する", () => {
    assert.equal(odometerFromLastFuel(50_483, 128.4), 50_611);
    assert.equal(odometerFromLastFuel(50_483, 128.5), 50_612);
  });
});
