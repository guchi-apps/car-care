import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeFuelDashboardStats,
  computeFuelEfficiencyByLogId,
  computeFuelEfficiencyForLog,
  computeFuelEfficiencyHistory,
} from "./fuel-stats";
import { formatSignedDiff } from "./fuel-display";

function log(
  id: string,
  day: number,
  distanceKm: number,
  fuelAmount: number,
  isFull: boolean,
  odometer: number | null = null,
) {
  return {
    id,
    date: new Date(Date.UTC(2026, 0, day, 3)),
    createdAt: new Date(Date.UTC(2026, 0, day, 4)),
    distanceKm,
    fuelAmount,
    isFull,
    odometer,
    pricePerLiter: 170,
    totalCost: Math.round(fuelAmount * 170),
  };
}

const issueExample = [
  log("a", 1, 300, 20, true),
  log("b", 2, 200, 10, false),
  log("c", 3, 200, 20, true),
];

test("満タンでない給油の距離と給油量を次の満タンに合算する", () => {
  const byId = computeFuelEfficiencyByLogId(issueExample);

  assert.equal(byId.get("c"), 400 / 30);
  assert.equal(byId.has("b"), false);

  const stats = computeFuelDashboardStats(issueExample);
  assert.equal(stats.latestEfficiency, 400 / 30);
  assert.equal(stats.averageEfficiency, (15 + 400 / 30) / 2);
  assert.equal(stats.efficiencyHistory[1].distanceKm, 400);
});

test("毎回満タンなら1件ごとの距離 ÷ 給油量になる", () => {
  const history = computeFuelEfficiencyHistory([
    log("b", 2, 200, 16, true),
    log("a", 1, 300, 20, true),
  ]);

  assert.deepEqual(
    history.map((point) => point.kmPerLiter),
    [300 / 20, 200 / 16],
  );
});

test("同じ日の2回の給油はオドメーター順に合算する", () => {
  const byId = computeFuelEfficiencyByLogId([
    log("full", 2, 100, 10, true, 1300),
    log("partial", 2, 200, 10, false, 1200),
  ]);

  assert.equal(byId.get("full"), 300 / 20);
});

test("入力中の新しい記録も直前の満タンでない給油を合算する", () => {
  const draft = {
    date: new Date(Date.UTC(2026, 0, 2, 3)),
    distanceKm: 200,
    fuelAmount: 20,
    isFull: true,
  };

  // 同じ日の保存済みの記録は、入力中の記録より前に置く
  const result = computeFuelEfficiencyForLog(draft, issueExample.slice(0, 2));

  assert.equal(result?.kmPerLiter, 400 / 30);
});

test("以前の満タンの有無と合算した件数を返す", () => {
  const draft = {
    date: new Date(Date.UTC(2026, 0, 2, 3)),
    distanceKm: 200,
    fuelAmount: 20,
    isFull: true,
  };

  const first = computeFuelEfficiencyForLog(draft, []);
  assert.equal(first?.hasPreviousFull, false);
  assert.equal(first?.fillCount, 1);

  const afterPartial = computeFuelEfficiencyForLog(draft, [
    { ...draft, date: new Date(Date.UTC(2026, 0, 1, 3)), isFull: false },
  ]);
  assert.equal(afterPartial?.hasPreviousFull, false);
  assert.equal(afterPartial?.fillCount, 2);

  const afterFull = computeFuelEfficiencyForLog(draft, [
    { ...draft, date: new Date(Date.UTC(2026, 0, 1, 3)) },
  ]);
  assert.equal(afterFull?.hasPreviousFull, true);
  assert.equal(afterFull?.fillCount, 1);
});

test("編集中の記録は保存済みの値でなく入力値で計算する", () => {
  const result = computeFuelEfficiencyForLog(
    { ...issueExample[2], fuelAmount: 40 },
    issueExample,
  );

  assert.equal(result?.kmPerLiter, 400 / 50);
});

test("過去の日付で入力した記録は、後の記録を含めない", () => {
  const result = computeFuelEfficiencyForLog(
    {
      date: new Date(Date.UTC(2026, 0, 1, 15)),
      distanceKm: 100,
      fuelAmount: 10,
      isFull: true,
    },
    issueExample,
  );

  assert.equal(result?.kmPerLiter, 10);
});

test("満タンでない記録と入力途中の値は燃費を出さない", () => {
  assert.equal(computeFuelEfficiencyForLog(issueExample[1], issueExample), null);
  assert.equal(
    computeFuelEfficiencyForLog(
      { ...issueExample[2], distanceKm: Number.NaN },
      issueExample,
    ),
    null,
  );
});

test("サマリーの差分は記録が0件・1件なら出さない", () => {
  const empty = computeFuelDashboardStats([], 1000);
  assert.equal(empty.latestPricePerLiter, null);
  assert.equal(empty.priceDiffFromPrevious, null);
  assert.equal(empty.efficiencyDiffFromAverage, null);
  assert.equal(empty.latestFillDate, null);
  assert.equal(empty.daysSinceLatestFill, null);

  const single = computeFuelDashboardStats([log("a", 1, 300, 20, true)]);
  assert.equal(single.latestPricePerLiter, 170);
  assert.equal(single.priceDiffFromPrevious, null);
  assert.equal(single.efficiencyDiffFromAverage, null);
});

test("直近と前回は給油した順で決め、経過日数は日本時間の暦日で数える", () => {
  const stats = computeFuelDashboardStats(
    [
      { ...log("later", 2, 100, 10, true, 1300), pricePerLiter: 165 },
      { ...log("earlier", 2, 200, 10, false, 1200), pricePerLiter: 168 },
      { ...log("first", 1, 300, 20, true, 1000), pricePerLiter: 172 },
    ],
    null,
    // 日本時間では1月10日の0時過ぎ
    new Date(Date.UTC(2026, 0, 9, 15, 30)),
  );

  assert.equal(stats.latestPricePerLiter, 165);
  // 単価グラフの最後の点と一致する
  assert.equal(stats.priceTrend.at(-1)?.pricePerLiter, 165);
  assert.equal(stats.priceDiffFromPrevious, -3);
  assert.equal(stats.daysSinceLatestFill, 8);
  assert.equal(stats.efficiencyDiffFromAverage, 0);
});

test("差は表示桁に丸めてから符号を決める", () => {
  assert.deepEqual(formatSignedDiff(0.78, 1), { text: "+0.8", direction: 1 });
  assert.deepEqual(formatSignedDiff(-3, 0), { text: "−3", direction: -1 });
  assert.deepEqual(formatSignedDiff(-0.04, 1), { text: "±0.0", direction: 0 });
});
