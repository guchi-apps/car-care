/**
 * ドラぷらのルートの地点（出発・JCT・到着）の間を、手元の道路の線に沿って結ぶ（#446）。
 * 道路の形はドラぷらから取れないため、距離がドラぷらの表示と大きく違う経路は使わない。
 */

export type LatLon = [number, number];

export type RoadGraph = {
  nodes: LatLon[];
  edges: { to: number; km: number }[][];
  segments: [number, number][];
};

/** 別々の線の端をつなぐ距離（km）。JCT では線が数十 m 離れていることがある。 */
const STITCH_KM = 0.15;
const AREA_DEGREES = 0.02;
/** STITCH_KM を度にした余白。 */
const MARGIN = 0.002;
/** 地点から道路を探す距離（km）。 */
const SNAP_KM = 0.6;
/** 表示の距離に対して許す比。外れたら別の道をたどっている。 */
const MIN_RATIO = 0.75;
const MAX_RATIO = 1.3;
const SLACK_KM = 0.5;

const KM_PER_DEGREE = 111;
const scale = (lat: number) => Math.cos((lat * Math.PI) / 180);

export function distanceKm(a: LatLon, b: LatLon): number {
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) * scale(a[0])) * KM_PER_DEGREE;
}

export function buildRoadGraph(lines: LatLon[][]): RoadGraph {
  const nodes: LatLon[] = [];
  const edges: RoadGraph["edges"] = [];
  const segments: RoadGraph["segments"] = [];
  const ids = new Map<string, number>();
  // 約200m四方の升目。端の近くの点を全点と比べないため
  const cells = new Map<string, number[]>();
  const cellOf = ([lat, lon]: LatLon) => [Math.floor(lat / 0.002), Math.floor(lon / 0.002)];

  const node = (point: LatLon) => {
    const key = `${point[0]},${point[1]}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = nodes.push(point) - 1;
      ids.set(key, id);
      edges.push([]);
      const cell = cellOf(point).join(":");
      const list = cells.get(cell);
      if (list) list.push(id);
      else cells.set(cell, [id]);
    }
    return id;
  };
  const connect = (a: number, b: number) => {
    const km = distanceKm(nodes[a], nodes[b]);
    edges[a].push({ to: b, km });
    edges[b].push({ to: a, km });
  };

  const ends: number[] = [];
  for (const line of lines) {
    let previous: number | null = null;
    for (const point of line) {
      const id = node(point);
      if (previous !== null && previous !== id) {
        connect(previous, id);
        segments.push([previous, id]);
      }
      previous = id;
    }
    if (line.length > 1) ends.push(node(line[0]), node(line[line.length - 1]));
  }

  // 線の途中へ合流する端は、近くの点が無くても区間へ直接つなぐ
  // 区間は約2km四方の升目に入れておく（端ごとに全区間を調べると数秒かかる）
  const areas = new Map<string, [number, number][]>();
  const area = (value: number) => Math.floor(value / AREA_DEGREES);
  for (const segment of segments) {
    const [a, b] = [nodes[segment[0]], nodes[segment[1]]];
    if (distanceKm(a, b) <= STITCH_KM) continue;
    for (let r = area(Math.min(a[0], b[0]) - MARGIN); r <= area(Math.max(a[0], b[0]) + MARGIN); r++) {
      for (let c = area(Math.min(a[1], b[1]) - MARGIN); c <= area(Math.max(a[1], b[1]) + MARGIN); c++) {
        const key = `${r}:${c}`;
        const list = areas.get(key);
        if (list) list.push(segment);
        else areas.set(key, [segment]);
      }
    }
  }
  for (const end of ends) {
    const [row, column] = cellOf(nodes[end]);
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = column - 1; c <= column + 1; c++) {
        for (const other of cells.get(`${r}:${c}`) ?? []) {
          if (other !== end && distanceKm(nodes[end], nodes[other]) <= STITCH_KM) {
            connect(end, other);
          }
        }
      }
    }
    for (const [a, b] of areas.get(`${area(nodes[end][0])}:${area(nodes[end][1])}`) ?? []) {
      if (a === end || b === end) continue;
      if (project(nodes[end], nodes[a], nodes[b]).off <= STITCH_KM) {
        connect(end, a);
        connect(end, b);
      }
    }
  }

  return { nodes, edges, segments };
}

/** 点を区間へ下ろした位置と、そこまでの距離。 */
function project(point: LatLon, [ay, ax]: LatLon, [by, bx]: LatLon) {
  const k = scale(point[0]);
  const dx = (bx - ax) * k;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((point[1] - ax) * k * dx + (point[0] - ay) * dy) / length))
    : 0;
  const on: LatLon = [ay + (by - ay) * t, ax + (bx - ax) * t];
  return { on, off: distanceKm(point, on) };
}

/** 地点の近くの区間の両端を、そこまでの距離つきで返す。 */
function snap(graph: RoadGraph, point: LatLon): Map<number, number> {
  const found = new Map<number, number>();
  for (const [a, b] of graph.segments) {
    const { on, off } = project(point, graph.nodes[a], graph.nodes[b]);
    if (off > SNAP_KM) continue;
    for (const id of [a, b]) {
      const cost = off + distanceKm(on, graph.nodes[id]);
      if (cost < (found.get(id) ?? Infinity)) found.set(id, cost);
    }
  }
  return found;
}

/** 距離の小さい順に取り出すための二分ヒープ。 */
class Heap {
  private items: [number, number][] = [];

  push(km: number, id: number) {
    const items = this.items;
    let i = items.push([km, id]) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= km) break;
      [items[i], items[parent]] = [items[parent], items[i]];
      i = parent;
    }
  }

  pop(): [number, number] | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length && last) {
      items[0] = last;
      for (let i = 0; ; ) {
        let next = i * 2 + 1;
        if (next >= items.length) break;
        if (next + 1 < items.length && items[next + 1][0] < items[next][0]) next++;
        if (items[i][0] <= items[next][0]) break;
        [items[i], items[next]] = [items[next], items[i]];
        i = next;
      }
    }
    return top;
  }
}

/** `from` から `to` までの道路沿いの線。距離 `km` に合う経路が無ければ null。 */
export function traceRoad(
  graph: RoadGraph,
  from: LatLon,
  to: LatLon,
  km: number,
): LatLon[] | null {
  const starts = snap(graph, from);
  const goals = snap(graph, to);
  const limit = km * MAX_RATIO + SLACK_KM;
  const best = new Map<number, number>(starts);
  const previous = new Map<number, number>();
  const heap = new Heap();
  for (const [id, cost] of starts) heap.push(cost, id);

  let end: number | null = null;
  let total = Infinity;
  for (let item = heap.pop(); item; item = heap.pop()) {
    const [cost, id] = item;
    if (cost > limit || cost >= total) break;
    if (cost > (best.get(id) ?? Infinity)) continue;
    const rest = goals.get(id);
    if (rest !== undefined && cost + rest < total) {
      end = id;
      total = cost + rest;
    }
    for (const edge of graph.edges[id]) {
      const next = cost + edge.km;
      if (next < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, next);
        previous.set(edge.to, id);
        heap.push(next, edge.to);
      }
    }
  }

  if (end === null || total > limit || total < km * MIN_RATIO - SLACK_KM) return null;

  const path: LatLon[] = [to];
  for (let id: number | undefined = end; id !== undefined; id = previous.get(id)) {
    path.push(graph.nodes[id]);
  }
  path.push(from);
  return path.reverse();
}
