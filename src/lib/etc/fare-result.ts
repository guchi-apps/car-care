/**
 * ドラぷらの料金検索の結果ページ（HTML）から、ルートごとの料金を読み取る（#437）。
 * 公式の API ではないため、ページの作りが変わると読み取れなくなる。その場合は `ok: false` を返す。
 *
 * 料金は冒頭の一覧表（`table-route`）だけから読む。下の詳細には区間ごとの内訳が同じ
 * 「通常料金」などの見出しで並ぶため、ページ全体を見出しで拾うと内訳を合計と取り違える。
 * 詳細からは経由地点・道路名・渋滞の予測だけを読む（#446）。読めなくても料金は返す。
 */

/** 次の地点までの区間。 */
export type RouteSection = {
  road: string;
  distance: string;
  km: number;
  minutes: number;
  /** 渋滞が予測されるときの、渋滞がない場合の分数。予測が無ければ null。 */
  normalMinutes: number | null;
};

/** ルート上の地点（出発・JCT・到着など）。 */
export type RoutePoint = {
  name: string;
  lat: number;
  lon: number;
  /** その地点の渋滞予測（ドラとら）の URL。無ければ null。 */
  forecastUrl: string | null;
  section: RouteSection | null;
};

export type FareRoute = {
  /** 通常料金・ETC料金・ETC2.0料金（円）。読めない欄は null。 */
  normal: number | null;
  etc: number | null;
  etc2: number | null;
  /** 所要時間と距離は表示どおりの文字列。`time` は渋滞考慮時間。 */
  time: string;
  normalTime: string;
  distance: string;
  /** 経由地点。詳細が読めなければ空。 */
  points: RoutePoint[];
};

export type FareResult =
  | {
      ok: true;
      /** ドラぷらが実際に検索した区間（「〇〇から△△」）。走行方向の制限で IC が変わることがある。 */
      title: string;
      routes: FareRoute[];
    }
  | { ok: false; message: string };

const UNREADABLE =
  "ドラぷらの検索結果を読み取れませんでした。下のリンクから確認してください。";

const text = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();

const yen = (cell: string): number | null => {
  const match = cell.match(/^([\d,]+)\s*円$/);
  return match ? Number(match[1].replace(/,/g, "")) : null;
};

/** 「度,分,秒,1/100秒」を度にする。 */
const degrees = (value: string) => {
  const [d, m, sec, cs] = value.split(",").map(Number);
  return d + m / 60 + (sec + cs / 100) / 3600;
};

function parseSection(html: string): RouteSection | null {
  const block = html.match(/<p class="txt-distance">([\s\S]*?)<\/p>/)?.[1];
  if (!block) return null;
  const flat = text(block).replace(/\s+/g, " ");
  const match = flat.match(/^(.*?) ([\d.]+)km (?:渋滞)?\s*(\d+)分(?:（通常(\d+)分）)?/);
  if (!match) return null;
  const [, road, km, minutes, normal] = match;
  return {
    // 「【E88】京滋バイパス」の路線番号は落とす
    road: road.replace(/^【[^】]*】/, "").trim(),
    distance: `${km}km`,
    km: Number(km),
    minutes: Number(minutes),
    normalMinutes: normal ? Number(normal) : null,
  };
}

/** 詳細の「route-flow」をルートごとに読む。並びは一覧表のルートと同じ。 */
function parseRoutePoints(html: string): RoutePoint[][] {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/class="route-flow"/)
    .slice(1)
    .map((flow) => {
      const points: RoutePoint[] = [];
      for (const block of flow.split(/(?=<dl[^>]*data-iccode=)/).slice(1)) {
        const name = block.match(/<span class="txt-place">([\s\S]*?)<\/span>/)?.[1];
        const position = block.match(/goTraffic\('([\d,]+)',\s*'([\d,]+)'\)/);
        if (!name || !position) return [];
        const forecast = block.match(
          /href="(https:\/\/www\.drivetraffic\.jp\/map\.html\?[^"]*)"/,
        )?.[1];
        points.push({
          name: text(name.replace(/<em>[\s\S]*?<\/em>/, "")),
          lat: degrees(position[1]),
          lon: degrees(position[2]),
          forecastUrl: forecast ? forecast.replace(/&amp;/g, "&") : null,
          section: parseSection(block),
        });
        // 最後のルートの後ろにはページの残りが続くので、到着地で打ち切る
        if (/^<dl[^>]*class="[^"]*\bgoal\b/.test(block)) break;
      }
      return points;
    });
}

/** 検索条件が受け付けられなかったときの文言（存在しない IC 名など）。 */
function readError(html: string): string | null {
  const start = html.indexOf('id="strutsErrArea"');
  if (start < 0) return null;

  const end = html.indexOf('id="startPlaceErr"', start);
  const area = html.slice(start, end < 0 ? start + 2000 : end);
  const messages = [...area.matchAll(/<div style="color:red;">([\s\S]*?)<\/div>/g)]
    .map((match) => text(match[1]))
    .filter(Boolean);

  return messages.length > 0 ? messages.join("\n") : null;
}

export function parseFareResult(html: string): FareResult {
  const error = readError(html);
  if (error) return { ok: false, message: error };

  const table = html.match(/<table class="table-route">([\s\S]*?)<\/table>/)?.[1];
  if (!table) return { ok: false, message: UNREADABLE };

  const flows = parseRoutePoints(html);
  const routes: FareRoute[] = [];
  for (const row of table.split(/<tr[\s>]/)) {
    // 値の並びは 通常料金・ETC料金・ETC2.0料金・通常時間・渋滞考慮時間・距離
    const cells = [...row.matchAll(/<span class="cell[^"]*">([\s\S]*?)<\/span>/g)].map((match) =>
      text(match[1]),
    );
    if (!row.includes("<td") || cells.length !== 6) continue;

    const [normal, etc, etc2, normalTime, time, distance] = cells;
    routes.push({
      normal: yen(normal),
      etc: yen(etc),
      etc2: yen(etc2),
      time,
      normalTime,
      distance,
      points: flows[routes.length] ?? [],
    });
  }

  if (!routes.some((route) => route.normal !== null || route.etc !== null)) {
    return { ok: false, message: UNREADABLE };
  }

  const title = text(html.match(/<title>([\s\S]*?)の高速料金・ルート/)?.[1] ?? "");
  return { ok: true, title, routes };
}
