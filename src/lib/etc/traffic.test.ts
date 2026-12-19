import assert from "node:assert/strict";
import { test } from "node:test";

import { parseTrafficResponse, tokyoToWgs, trafficTierFor } from "./traffic";

// 実測の応答の形を縮めたもの。座標は架空（ミリ秒単位・日本測地系）
const ms = (deg: number) => Math.round(deg * 3_600_000);
const vline = (...points: [number, number][]) =>
  points.flatMap(([lat, lon]) => [ms(lon), ms(lat)]).join(",");

const response = {
  header: { status: "k0100000", err_message: "", return_code: "0000", row_num: 4, date_time: "202612192204" },
  data: {
    "65535": [{ traffic_type_cd: "65535", vline: vline([35.5, 139.5], [35.51, 139.51]) }],
    "21000": [{ traffic_type_cd: "21000", vline: vline([36, 140], [36.01, 140]) }],
    "27200": [{ traffic_type_cd: "27200", vline: vline([43, 141], [43.01, 141]) }],
    ZZZZZ: [{ traffic_type_cd: "ZZZZZ", vline: vline([34, 135], [34.01, 135]) }],
  },
};

test("渋滞・通行止・規制に分け、知らない種別は出さない", () => {
  const result = parseTrafficResponse(response);
  assert.ok(result.ok);
  assert.equal(result.updatedAt, "2026-12-19T22:04");
  assert.deepEqual(
    result.lines.map((line) => line.kind).sort(),
    ["closed", "jam", "restricted"],
  );
});

test("座標を日本測地系から世界測地系へ換算する", () => {
  const result = parseTrafficResponse(response);
  assert.ok(result.ok);
  const jam = result.lines.find((line) => line.kind === "jam");
  assert.deepEqual(jam?.path[0], tokyoToWgs(35.5, 139.5));
  // 東京付近では北へ約350m・西へ約290mずれる
  const [lat, lon] = tokyoToWgs(35.5, 139.5);
  assert.ok(lat > 35.503 && lat < 35.504);
  assert.ok(lon > 139.496 && lon < 139.497);
});

test("失敗の応答・壊れた線は読まない", () => {
  assert.equal(parseTrafficResponse({ header: { status: "error", message: "Invalid" }, data: [] }).ok, false);
  assert.equal(parseTrafficResponse("<!DOCTYPE html>").ok, false);
  assert.equal(parseTrafficResponse(null).ok, false);

  const broken = parseTrafficResponse({
    header: response.header,
    data: { "65535": [{ vline: "1,2,3" }, { vline: "a,b,c,d" }, {}] },
  });
  assert.ok(broken.ok);
  assert.equal(broken.lines.length, 0);
});

test("地図の縮尺に合う段を選ぶ", () => {
  assert.equal(trafficTierFor(6), 5);
  assert.equal(trafficTierFor(10), 8);
  assert.equal(trafficTierFor(14), 11);
});
