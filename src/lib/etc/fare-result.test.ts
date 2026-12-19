import assert from "node:assert/strict";
import { test } from "node:test";

import { parseFareResult } from "./fare-result";

const row = (cells: string[]) => `
  <tr>
    <td><a href="#anchor-route">ルート<em>1</em></a></td>
    <td><div class="cell-wrap">${cells
      .slice(0, 3)
      .map((c) => `<span class="cell">${c}</span>`)
      .join(" ")}</div></td>
    <td><div class="cell-wrap"><span class="cell">${cells[3]}</span> <span class="cell">${cells[4]}</span> <span class="cell distance">${cells[5]}</span></div></td>
  </tr>`;

const page = (rows: string) => `
  <title>入口町(架空県)から出口町(架空県)の高速料金・ルート | 料金検索</title>
  <table class="table-route">
    <tr><th>詳細</th><th><span class="cell">通常料金</span></th></tr>
    ${rows}
  </table>
  <!-- 詳細には区間ごとの内訳が同じ見出しで並ぶ -->
  <dl class="li-price"><dt>通常料金</dt><dd><em>9,999</em>円</dd></dl>
  <table class="table-price"><tr><td><span class="cell"><em>111</em>円</span></td></tr></table>`;

test("一覧表のルートごとの合計だけを読む", () => {
  const result = parseFareResult(
    page(
      row(["<em>1,230</em>円", "<em>980</em>円", "<em>900</em>円", "1時間", "1時間5分", "40.5km"]) +
        row(["<em>2,000</em>円", "－", "－", "50分", "55分", "42.0km"]),
    ),
  );

  assert.deepEqual(result, {
    ok: true,
    title: "入口町(架空県)から出口町(架空県)",
    routes: [
      { normal: 1230, etc: 980, etc2: 900, time: "1時間5分", normalTime: "1時間", distance: "40.5km", points: [] },
      { normal: 2000, etc: null, etc2: null, time: "55分", normalTime: "50分", distance: "42.0km", points: [] },
    ],
  });
});

test("IC が認識されないときはドラぷらの文言を返す", () => {
  const result = parseFareResult(`
    <div id="strutsErrArea">
      <div style="color:red;">出発ICの読みに該当するICが存在しません。<BR></div>
    </div>
    <div id="startPlaceErr" style="color:red;"></div>`);

  assert.deepEqual(result, { ok: false, message: "出発ICの読みに該当するICが存在しません。" });
});

test("表が無い・料金が読めないときは失敗にする", () => {
  assert.equal(parseFareResult("<html></html>").ok, false);
  assert.equal(parseFareResult(page(row(["?", "?", "?", "", "", ""]))).ok, false);
});

const point = (cls: string, name: string, lat: string, lon: string, distance = "") => `
  <dl class="js-accordion ${cls}" data-iccode="000">
    <dt><span class="txt-place"><img src="x.png" alt="">${name}</span></dt>
    <dd><ul>
      <li><a href="https://www.drivetraffic.jp/map.html?t=p&amp;fctime=200001010000&amp;lat=${lat}">渋滞予測</a></li>
      <li><a href="javascript:goTraffic('${lat}','${lon}')">交通情報</a></li>
    </ul>${distance ? `<p class="txt-distance">${distance}</p>` : ""}</dd>
  </dl>`;

test("詳細から経由地点・道路名・渋滞の予測を読む", () => {
  const result = parseFareResult(
    page(row(["<em>100</em>円", "<em>90</em>円", "<em>90</em>円", "20分", "28分", "20.0km"])) +
      `<div class="route-flow">
        ${point("start", "入口町<em>START!</em>", "35,30,0,0", "139,0,0,0", "【E0】架空自動車道\u3000\n12.0km <br> 渋滞<em>18</em>分<span>（通常<em>10</em>分）</span><!--<em>10</em>分-->")}
        ${point("", "中町ＪＣＴ", "35,33,0,0", "139,6,0,0", "架空バイパス 8.0km <br> <em>10</em>分")}
        ${point("goal", "出口町<em>GOAL!</em>", "35,36,0,0", "139,12,0,0")}
      </div>
      <dl data-iccode="999"><dt>対象外</dt></dl>`,
  );

  assert.ok(result.ok);
  const [start, middle, goal] = result.routes[0].points;
  assert.equal(result.routes[0].points.length, 3);
  assert.equal(start.name, "入口町");
  assert.equal(start.lat, 35.5);
  assert.equal(start.lon, 139);
  assert.equal(
    start.forecastUrl,
    "https://www.drivetraffic.jp/map.html?t=p&fctime=200001010000&lat=35,30,0,0",
  );
  assert.deepEqual(start.section, {
    road: "架空自動車道",
    distance: "12.0km",
    km: 12,
    minutes: 18,
    normalMinutes: 10,
  });
  assert.equal(middle.section?.normalMinutes, null);
  assert.equal(goal.section, null);
});
