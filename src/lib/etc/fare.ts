/**
 * IC 間の高速料金の調べ方（#430・#437）。料金はアプリで計算せず、ドラぷら（NEXCO東日本）の
 * 料金検索の結果を読み取って出す。あわせて自分の過去の支払額を出す。
 *
 * ブラウザで使うので、サーバー専用のモジュールは読み込まない。
 */

/** `public/data/interchanges.json` の1件（`scripts/generate-ic-data.mjs` が作る）。 */
export type Interchange = {
  n: string;
  la: number;
  lo: number;
  /** 路線名（同名の IC を見分ける表示用）。 */
  r: string;
  /** ドラぷらでの名前。突き合わせできなかった IC には無い。 */
  d?: string;
};

export type EtcCarType = "0" | "1" | "2";

export const ETC_CAR_TYPES: { value: EtcCarType; label: string }[] = [
  { value: "0", label: "軽自動車等" },
  { value: "1", label: "普通車" },
  { value: "2", label: "中型車" },
];

const normalize = (value: string) =>
  value.normalize("NFKC").replace(/[ヶｹ]/g, "ケ").replace(/\s/g, "");

export function searchInterchanges(
  list: Interchange[],
  query: string,
  limit = 8,
): Interchange[] {
  const q = normalize(query);
  if (!q) return [];

  const rank = (ic: Interchange) => {
    const name = normalize(ic.n);
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    return name.includes(q) || normalize(ic.d ?? "").includes(q) ? 2 : 3;
  };

  return list
    .map((ic) => ({ ic, rank: rank(ic) }))
    .filter((entry) => entry.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.ic.n.localeCompare(b.ic.n, "ja"))
    .slice(0, limit)
    .map((entry) => entry.ic);
}

/**
 * `from`・`to` はドラぷらでの名前（`Interchange.d`）。画面の名前（`n`）を代わりに渡すと、
 * ドラぷら側の同名の別の IC として料金が出るので、対応の無い IC では検索しない（#443）。
 * `departAt` は `datetime-local` の値（`YYYY-MM-DDTHH:mm`）。
 */
export function buildDriveplazaUrl(input: {
  from: string;
  to: string;
  departAt: string;
  carType: EtcCarType;
}): string {
  const params = new URLSearchParams({
    startPlaceKana: input.from,
    arrivePlaceKana: input.to,
    kind: "1",
    priority: "1",
    carType: input.carType,
  });

  const match = input.departAt.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) {
    const [, year, month, day, hour, minute] = match;
    params.set("searchYear", year);
    params.set("searchMonth", String(Number(month)));
    params.set("searchDay", String(Number(day)));
    params.set("searchHour", String(Number(hour)));
    params.set("searchMinute", String(Number(minute)));
  }

  return `https://www.driveplaza.com/dp/SearchQuick?${params.toString()}`;
}

/**
 * IC 名を比べるための形。路線の括弧書きと末尾の「IC」「スマート」などを落とす。
 * 残った名前は完全一致で比べる（「郡山」と「郡山南」は別の IC）。
 */
export function toSectionName(name: string): string {
  return normalize(name)
    .replace(/\([^)]*\)/g, "")
    .replace(/料金所$/, "")
    .replace(/(SA|PA)?(SIC|IC)$/, "")
    .replace(/(SA|PA|スマート)$/, "");
}

/**
 * 明細の区間（「A－B」「A～B」）を入口・出口に分ける。分けられなければ null。
 * 長音の「ー」は区切りにしない。NFKC で全角の「－」「～」は半角へ揃う。
 */
export function splitSection(section: string): [string, string] | null {
  const parts = section
    .normalize("NFKC")
    .split(/[-~〜‐‑–—―−→⇒]/)
    .map((part) => toSectionName(part));

  return parts.length === 2 && parts[0] && parts[1] ? [parts[0], parts[1]] : null;
}

/** 入口・出口がどちらも選んだ IC と一致する明細だけを返す（向きも区別する）。 */
export function findSectionUsages<T extends { section: string }>(
  usages: T[],
  from: Interchange,
  to: Interchange,
): T[] {
  const names = (ic: Interchange) =>
    new Set([toSectionName(ic.n), ...(ic.d ? [toSectionName(ic.d)] : [])]);
  const fromNames = names(from);
  const toNames = names(to);

  return usages.filter((usage) => {
    const split = splitSection(usage.section);
    return split !== null && fromNames.has(split[0]) && toNames.has(split[1]);
  });
}
