/**
 * ドラぷらの料金検索の結果ページ（HTML）から、ルートごとの料金を読み取る（#437）。
 * 公式の API ではないため、ページの作りが変わると読み取れなくなる。その場合は `ok: false` を返す。
 *
 * 料金は冒頭の一覧表（`table-route`）だけから読む。下の詳細には区間ごとの内訳が同じ
 * 「通常料金」などの見出しで並ぶため、ページ全体を見出しで拾うと内訳を合計と取り違える。
 */

export type FareRoute = {
  /** 通常料金・ETC料金・ETC2.0料金（円）。読めない欄は null。 */
  normal: number | null;
  etc: number | null;
  etc2: number | null;
  /** 所要時間と距離は表示どおりの文字列。 */
  time: string;
  distance: string;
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

  const routes: FareRoute[] = [];
  for (const row of table.split(/<tr[\s>]/)) {
    // 値の並びは 通常料金・ETC料金・ETC2.0料金・通常時間・渋滞考慮時間・距離
    const cells = [...row.matchAll(/<span class="cell[^"]*">([\s\S]*?)<\/span>/g)].map((match) =>
      text(match[1]),
    );
    if (!row.includes("<td") || cells.length !== 6) continue;

    const [normal, etc, etc2, , time, distance] = cells;
    routes.push({ normal: yen(normal), etc: yen(etc), etc2: yen(etc2), time, distance });
  }

  if (!routes.some((route) => route.normal !== null || route.etc !== null)) {
    return { ok: false, message: UNREADABLE };
  }

  const title = text(html.match(/<title>([\s\S]*?)の高速料金・ルート/)?.[1] ?? "");
  return { ok: true, title, routes };
}
