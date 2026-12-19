// 国土数値情報 N06 に収録されていない道路（第二京阪道路・京滋バイパス）の線と IC を
// OpenStreetMap から作る（#446）。手動で実行し、出力をコミットする。
//
//   node scripts/generate-osm-road-data.mjs
//
// 出典は OpenStreetMap（ODbL 1.0）。ライセンスが違うため、N06 から作るファイルとは混ぜずに
// `public/data/osm-roads.json`・`public/data/osm-interchanges.json` へ分けて書き出す。
import { writeFileSync } from "node:fs";

import { simplify } from "./simplify-line.mjs";

const QUERY = `[out:json][timeout:60][bbox:34.68,135.53,35.02,135.96];
(way["highway"~"^(motorway|motorway_link)$"]["name"~"第二京阪|京滋バイパス"];node["highway"="motorway_junction"];);
out body geom;`;

/**
 * OSM の IC 名、ドラぷらへ渡す名前（IC 候補の口で確認したもの）、路線名、画面の名前（OSM と変えるとき）。
 * interchanges.json に同じドラぷら名がある IC（久御山・久御山淀）は入れない。
 */
const INTERCHANGES = [
  ["瀬田東JCT/IC", "瀬田東(京滋バイパス)", "京滋バイパス", "瀬田東(京滋バイパス)"],
  ["石山IC", "石山", "京滋バイパス"],
  ["南郷IC", "南郷(京滋バイパス)", "京滋バイパス"],
  ["笠取IC", "笠取(ETC専用)", "京滋バイパス"],
  ["宇治東IC", "宇治東(ETC専用)", "京滋バイパス"],
  ["宇治西IC", "宇治西(ETC専用)", "京滋バイパス"],
  ["巨椋IC", "巨椋", "京滋バイパス"],
  ["巨椋池IC", "巨椋池", "第二京阪道路"],
  ["久御山南IC", "久御山南", "第二京阪道路"],
  ["八幡東IC", "八幡東", "第二京阪道路"],
  ["京田辺松井IC", "京田辺松井", "第二京阪道路"],
  ["枚方東IC", "枚方東(ETC専用)", "第二京阪道路"],
  ["枚方学研IC", "枚方学研", "第二京阪道路"],
  ["交野北IC", "交野北(ETC専用)", "第二京阪道路"],
  ["交野南IC", "交野南", "第二京阪道路"],
  ["寝屋川北IC", "寝屋川北", "第二京阪道路"],
  ["寝屋川南IC", "寝屋川南", "第二京阪道路"],
  ["第二京阪門真IC", "第二京阪門真", "第二京阪道路"],
];

const response = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: { "User-Agent": "car-care-data-script" },
  body: new URLSearchParams({ data: QUERY }),
  signal: AbortSignal.timeout(120_000),
});
if (!response.ok) throw new Error(`Overpass の取得に失敗: ${response.status}`);
const { elements } = await response.json();

const lines = elements
  .filter((e) => e.type === "way")
  .map((way) =>
    simplify(way.geometry.map((p) => [p.lon, p.lat])).map(([lo, la]) => [
      Number(la.toFixed(4)),
      Number(lo.toFixed(4)),
    ]),
  );

const average = (values) => Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(5));
const interchanges = INTERCHANGES.map(([osmName, d, r, label]) => {
  const nodes = elements.filter((e) => e.type === "node" && e.tags?.name === osmName);
  if (nodes.length === 0) throw new Error(`OSM に IC がありません: ${osmName}`);
  return {
    n: label ?? osmName.replace(/IC$/, ""),
    la: average(nodes.map((p) => p.lat)),
    lo: average(nodes.map((p) => p.lon)),
    r,
    d,
  };
});

const write = (file, rows) =>
  writeFileSync(file, `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`);
write("public/data/osm-roads.json", lines);
write("public/data/osm-interchanges.json", interchanges);
console.log(`線 ${lines.length}本 / IC ${interchanges.length}件`);
