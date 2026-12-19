import assert from "node:assert/strict";
import { test } from "node:test";

import { buildRoadGraph, traceRoad, type LatLon } from "./route-path";

// 架空の座標。曲がった道（2本の線が約50m離れてつながる）
const west: LatLon[] = [
  [40, 140],
  [40.05, 140],
];
const north: LatLon[] = [
  [40.0504, 140],
  [40.05, 140.05],
];
const graph = buildRoadGraph([west, north]);

test("離れた線の端をつないで道路沿いにたどる", () => {
  const path = traceRoad(graph, [40, 140], [40.05, 140.05], 9.8);
  assert.ok(path);
  assert.deepEqual(path[0], [40, 140]);
  assert.deepEqual(path.at(-1), [40.05, 140.05]);
  assert.ok(path.some(([lat, lon]) => lat >= 40.05 && lon === 140));
});

test("表示の距離と合わない経路や、道路が無い地点は使わない", () => {
  assert.equal(traceRoad(graph, [40, 140], [40.05, 140.05], 4), null);
  assert.equal(traceRoad(graph, [40, 140], [40.05, 140.05], 30), null);
  assert.equal(traceRoad(graph, [40, 140], [41, 141], 150), null);
});
