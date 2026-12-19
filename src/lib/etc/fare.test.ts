import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildDriveplazaUrl,
  findSectionUsages,
  searchInterchanges,
  splitSection,
  type Interchange,
} from "./fare";

const ic = (n: string, d?: string): Interchange => ({ n, d, la: 0, lo: 0, r: "" });

test("区間は入口と出口の2つに分かれるときだけ使う", () => {
  assert.deepEqual(splitSection("入口A－出口B"), ["入口A", "出口B"]);
  assert.deepEqual(splitSection("入口AＩＣ～出口BＩＣ"), ["入口A", "出口B"]);
  assert.deepEqual(splitSection("インター東-ゲート"), ["インター東", "ゲート"]);
  assert.equal(splitSection("入口A"), null);
  assert.equal(splitSection("A－B－C"), null);
  assert.equal(splitSection(""), null);
});

test("名前が別の IC を含んでいても、完全一致しない区間は拾わない", () => {
  const usages = [
    { section: "郡山－池田" },
    { section: "郡山南－池田" },
    { section: "郡山－中国池田" },
    { section: "池田－郡山" },
  ];

  assert.deepEqual(
    findSectionUsages(usages, ic("郡山", "郡山(東北道)"), ic("池田", "池田(道東道)")),
    [{ section: "郡山－池田" }],
  );
});

test("スマートICとSAの表記は同じ IC として扱う", () => {
  assert.equal(
    findSectionUsages(
      [{ section: "山田スマート－川上" }],
      ic("山田SASIC", "山田ＳＡ"),
      ic("川上"),
    ).length,
    1,
  );
});

test("ドラぷらの URL は突き合わせた名前と日時・車種を渡す", () => {
  const url = new URL(
    buildDriveplazaUrl({
      from: ic("佐野SASIC", "佐野ＳＡ"),
      to: ic("名無し"),
      departAt: "2027-01-05T02:30",
      carType: "0",
    }),
  );

  assert.equal(url.searchParams.get("startPlaceKana"), "佐野ＳＡ");
  assert.equal(url.searchParams.get("arrivePlaceKana"), "名無し");
  assert.equal(url.searchParams.get("searchMonth"), "1");
  assert.equal(url.searchParams.get("searchDay"), "5");
  assert.equal(url.searchParams.get("searchHour"), "2");
  assert.equal(url.searchParams.get("carType"), "0");
});

test("IC 名の検索は完全一致・前方一致を先に出す", () => {
  const list = [ic("西浜"), ic("浜北"), ic("浜")];

  assert.deepEqual(
    searchInterchanges(list, "浜").map((i) => i.n),
    ["浜", "浜北", "西浜"],
  );
  assert.deepEqual(searchInterchanges(list, "  "), []);
});
