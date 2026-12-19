// ETC の料金検索（#430）で使う IC の一覧 `public/data/interchanges.json` を作る。手動で実行し、出力をコミットする。
//
//   node scripts/generate-ic-data.mjs <N06 の UTF-8 ディレクトリ> <ドラぷら一覧のキャッシュ.json>
//
// - 位置と名前: 国土数値情報 N06（高速道路時系列データ。CC BY 4.0）の接合部
//   https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N06-2025.html
// - ドラぷらへ渡す名前: ドラぷらの IC 候補（非公式の口）。表記が独自（「佐野ＳＡ」「郡山(東北道)」など）で
//   規則からは作れないので突き合わせる。キャッシュが無いときだけ、1秒ずつ空けて取りに行く
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [n06Dir, cachePath] = process.argv.slice(2);
if (!n06Dir || !cachePath) {
  console.error("使い方: node scripts/generate-ic-data.mjs <N06 UTF-8 dir> <cache.json>");
  process.exit(1);
}

/** 名前の突き合わせで決まらないもの。キーは「N06の名前」または「N06の名前@緯度(小数1桁か2桁)」 */
const OVERRIDES = {
  "堺@34.6": "堺(阪神高速)",
  "堺（R26）": "堺(国道２６)",
  "相模湖東出口": "相模湖東",
  "瀬田東JCT/IC": "瀬田東(名神高速道路)",
  "三郷料金所SIC": "三郷スマート",
  // null は「当てない」。別の地方の同名 IC しか候補に無いもの
  "高津@34.7": null,
  "野田@32.1": null,
  "丸の内@35.7": null,
  // 小郡道路の小郡。約5km北の中国道の小郡ICと同名で、距離の条件では見分けられない
  "小郡@34.08": null,
};

async function fetchDriveplazaList() {
  if (existsSync(cachePath)) return JSON.parse(readFileSync(cachePath, "utf8"));
  const keys =
    "あいうえおかがきぎくぐけげこごさざしじすずせぜそぞただちぢつてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもやゆよらりるれろわゔABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const all = new Map();
  for (const key of keys) {
    const res = await fetch(
      `https://www.driveplaza.com/community/icsearch_api.php?ic_type=start&val_word=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(30_000) },
    );
    if (!res.ok) throw new Error(`ドラぷらの候補取得に失敗: ${res.status}`);
    for (const [, item] of (await res.text()).matchAll(/<IcItem>([\s\S]*?)<\/IcItem>/g)) {
      const d = Object.fromEntries([...item.matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map((m) => [m[1], m[2]]));
      if (d.Name) all.set(`${d.Code} ${d.Name}`, d);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  const list = [...all.values()];
  writeFileSync(cachePath, JSON.stringify(list));
  return list;
}

const normalize = (s) => s.normalize("NFKC").replace(/[ヶｹ]/g, "ケ").replace(/\s/g, "");
const baseName = (s) =>
  normalize(s)
    .replace(/\([^)]*\)/g, "")
    .replace(/JCT\/IC$/, "")
    .replace(/(SA|PA)?(SIC|IC)$/, "")
    .replace(/(SA|PA|スマート)$/, "");
/** N06 の路線名は法定名（第一東海自動車道 = 東名 など）なので、通称へ読み替えてから比べる */
const ROAD_ALIASES = [
  [/第一東海自動車道/, "東名"],
  [/福岡高速/, "福岡都市高速"],
  [/第二東海自動車道/, "新東名"],
  [/中央自動車道西宮線/, "名神"],
  [/近畿自動車道伊勢線/, "伊勢・東名阪"],
  [/近畿自動車道名古屋・大阪線/, "東名阪・西名阪"],
  [/近畿自動車道紀勢線/, "阪和・紀勢"],
  [/近畿自動車道敦賀線/, "舞鶴若狭"],
  [/関越自動車道上越線/, "上信越"],
  [/北海道横断自動車道.*/, "道東・札樽"],
  [/四国横断自動車道/, "高松・高知・松山"],
];
const officialToCommon = (s) => ROAD_ALIASES.reduce((name, [from, to]) => name.replace(from, to), s);
const roadKey = (s) =>
  officialToCommon(normalize(s))
    .replace(/【[^】]*】|\([^)]*\)/g, "")
    .replace(/縦貫|横断|自動車道|高速道路|都市高速|高速|道路|都心|環状|[0-9]+号|線/g, "");

function commonLength(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = i + best + 1; j <= a.length && b.includes(a.slice(i, j)); j++) best = j - i;
  }
  return best;
}

const km = (a, b) =>
  Math.hypot((a.la - b.la) * 111, (a.lo - b.lo) * 111 * Math.cos((a.la * Math.PI) / 180));

const load = (name) => JSON.parse(readFileSync(path.join(n06Dir, name), "utf8")).features;

// 供用中（N06_014 = 9999）の IC・スマートIC。JCT でも「JCT/IC」は出入りできる
const points = [];
for (const f of load("N06-25_Joint.geojson")) {
  const p = f.properties;
  const name = p.N06_018;
  if (p.N06_014 !== 9999) continue;
  if (!["1", "2"].includes(p.N06_019) && !name.endsWith("JCT/IC")) continue;
  const [lo, la] = f.geometry.coordinates;
  const point = { n: name, la, lo, smart: p.N06_019 === "2" || name.endsWith("SIC") };
  if (points.some((q) => q.n === name && km(q, point) < 1)) continue;
  points.push(point);
}

// 各点の近くを通る路線名（同名の IC を見分けるのに使う）
const sections = load("N06-25_HighwaySection.geojson")
  .filter((f) => f.properties.N06_003 === 9999)
  .map((f) => ({ road: f.properties.N06_007, coords: f.geometry.coordinates.flat() }));
for (const p of points) {
  p.roads = [
    ...new Set(
      sections
        .filter((s) => s.coords.some(([lo, la]) => km(p, { la, lo }) < 1.5))
        .map((s) => s.road),
    ),
  ];
}

const byBase = new Map();
for (const item of await fetchDriveplazaList()) {
  const key = baseName(item.Name);
  byBase.set(key, [...(byBase.get(key) ?? []), item]);
}

const isSapa = (name) => /(SA|PA)$/.test(normalize(name));
const isSmart = (name) => normalize(name).endsWith("スマート");

function match(p) {
  const key = [2, 1].map((digits) => `${p.n}@${p.la.toFixed(digits)}`).find((k) => k in OVERRIDES);
  const override = OVERRIDES[key ?? p.n];
  if (override === null) return undefined;
  if (override) return (byBase.get(baseName(override)) ?? []).find((c) => c.Name === override);

  const base = baseName(p.n);
  let candidates = byBase.get(base) ?? [];
  const hint = normalize(p.n).match(/(SA|PA)(SIC|IC)?$/)?.[1];
  if (hint) {
    candidates = candidates.filter((c) => normalize(c.Name).endsWith(hint));
  } else {
    const preferred = candidates.filter((c) =>
      p.smart ? isSmart(c.Name) || isSapa(c.Name) : !isSmart(c.Name) && !isSapa(c.Name),
    );
    // スマートでない IC に、同名の SA・PA やスマートICの名前を当てない
    candidates = preferred.length > 0 || !p.smart ? preferred : candidates;
  }

  // 同じ名前の IC が離れた場所にもあるときは、候補が1つでも路線が合うものだけ採る
  const sapaHint = (name) => normalize(name).match(/(SA|PA)(SIC|IC)?$/)?.[1];
  const ambiguous = points.some(
    (q) => q !== p && baseName(q.n) === base && sapaHint(q.n) === sapaHint(p.n) && km(p, q) > 5,
  );
  if (candidates.length === 1 && !ambiguous) {
    const road = candidates[0].RoadName ?? "";
    if (!p.roads.some((r) => commonLength(roadKey(r), roadKey(road)) >= 2)) {
      weak.push(`${p.n}@${p.la.toFixed(1)} ${p.roads.join(",")} -> ${candidates[0].Name} ${road}`);
    }
    return candidates[0];
  }

  const scored = candidates
    .map((c) => ({
      c,
      score: Math.max(0, ...p.roads.map((r) => commonLength(roadKey(r), roadKey(c.RoadName ?? "")))),
    }))
    .sort((a, b) => b.score - a.score);
  if (scored[0]?.score >= 2 && scored[0].score > (scored[1]?.score ?? 0)) return scored[0].c;
  return undefined;
}

const unmatched = [];
// 同名は1件だけだが路線名が合わないもの。別の場所の同名ICでないかを目で確かめる
const weak = [];
const output = points.map((p) => {
  const found = match(p);
  if (!found) unmatched.push(`${p.n}@${p.la.toFixed(1)} [${p.roads.join(",")}]`);
  const road = (found?.RoadName ?? p.roads[0] ?? "").replace(/【[^】]*】/g, "");
  return {
    n: p.n,
    la: Number(p.la.toFixed(5)),
    lo: Number(p.lo.toFixed(5)),
    r: road,
    // ドラぷらへ渡す名前。突き合わせできなかったものは持たない
    ...(found ? { d: found.Name } : {}),
  };
});

writeFileSync("public/data/interchanges.json", `[\n${output.map((o) => JSON.stringify(o)).join(",\n")}\n]\n`);
console.log(`IC ${output.length}件 / ドラぷら名あり ${output.length - unmatched.length}件`);
console.log(`--- 未一致\n${unmatched.join("\n")}\n--- 路線名が合わないまま採用\n${weak.join("\n")}`);
