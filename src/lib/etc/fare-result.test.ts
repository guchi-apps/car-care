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
      { normal: 1230, etc: 980, etc2: 900, time: "1時間5分", distance: "40.5km" },
      { normal: 2000, etc: null, etc2: null, time: "55分", distance: "42.0km" },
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
