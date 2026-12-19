import assert from "node:assert/strict";
import { test } from "node:test";

import type { FareRoute, RoutePoint } from "./fare-result";
import { congestionMinutes, routeRoads } from "./route-summary";

const point = (road: string | null): RoutePoint => ({
  name: "架空",
  lat: 0,
  lon: 0,
  forecastUrl: null,
  section: road
    ? { road, distance: "1.0km", km: 1, minutes: 1, normalMinutes: null }
    : null,
});

test("通る道路名は注記を落とし、続きをまとめる", () => {
  assert.deepEqual(
    routeRoads([point("架空道路（支線）"), point("架空道路"), point("別の道路Ｃ区間"), point(null)]),
    ["架空道路", "別の道路"],
  );
});

test("渋滞で余分にかかる分数", () => {
  const route = (normalTime: string, time: string) => ({ normalTime, time }) as FareRoute;
  assert.equal(congestionMinutes(route("0時間47分", "0時間55分")), 8);
  assert.equal(congestionMinutes(route("50分", "1時間5分")), 15);
  assert.equal(congestionMinutes(route("1時間", "1時間")), 0);
  assert.equal(congestionMinutes(route("", "55分")), 0);
});
