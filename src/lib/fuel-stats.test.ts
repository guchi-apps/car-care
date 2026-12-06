import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeFuelDashboardStats,
  computeFuelEfficiencyByLogId,
  computeFuelEfficiencyForLog,
  computeFuelEfficiencyHistory,
} from "./fuel-stats";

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
