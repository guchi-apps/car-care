// 料金を調べる地図（#438）に重ねる高速道路の線 `public/data/highways.json` を作る。手動で実行し、出力をコミットする。
//
//   node scripts/generate-highway-data.mjs <N06 の UTF-8 ディレクトリ>
//
// 出典は IC の一覧と同じ国土数値情報 N06（高速道路時系列データ。CC BY 4.0）の区間。
// https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N06-2025.html
// 出力は線の配列で、各線は Leaflet にそのまま渡せる [緯度, 経度] の列。
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { simplify } from "./simplify-line.mjs";

const [n06Dir] = process.argv.slice(2);
if (!n06Dir) {
  console.error("使い方: node scripts/generate-highway-data.mjs <N06 UTF-8 dir>");
  process.exit(1);
}

const lines = JSON.parse(readFileSync(path.join(n06Dir, "N06-25_HighwaySection.geojson"), "utf8"))
  // 供用中（N06_003 = 9999）だけを出す
  .features.filter((f) => f.properties.N06_003 === 9999)
  .flatMap((f) =>
    f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates,
  )
  .map((line) => simplify(line).map(([lo, la]) => [Number(la.toFixed(4)), Number(lo.toFixed(4))]));

writeFileSync("public/data/highways.json", `[\n${lines.map((l) => JSON.stringify(l)).join(",\n")}\n]\n`);
console.log(`線 ${lines.length}本 / 点 ${lines.reduce((sum, l) => sum + l.length, 0)}個`);
