import type { FareRoute, RoutePoint } from "./fare-result";

/** 道路名の表記をそろえる。支線や区間の注記は、ルートの違いを見分けるのには要らない。 */
export function roadLabel(road: string): string {
  return road
    .normalize("NFKC")
    .replace(/\([^)]*\)/g, "")
    .replace(/[A-Z]区間$/, "")
    .trim();
}

/** 通る道路名を順に並べる。同じ道路が続くところは1つにまとめる。 */
export function routeRoads(points: RoutePoint[]): string[] {
  return points
    .map((point) => (point.section ? roadLabel(point.section.road) : ""))
    .filter((road, index, roads) => road !== "" && road !== roads[index - 1]);
}

const minutes = (time: string): number | null => {
  const match = time.match(/^(?:(\d+)時間)?(?:(\d+)分)?$/);
  return match && time ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) : null;
};

/** 渋滞で余分にかかる分数。予測が無ければ 0。 */
export function congestionMinutes(route: FareRoute): number {
  const normal = minutes(route.normalTime);
  const expected = minutes(route.time);
  return normal === null || expected === null ? 0 : Math.max(0, expected - normal);
}
