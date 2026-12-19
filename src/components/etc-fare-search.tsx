"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import type { Map as LeafletMap } from "leaflet";

import "leaflet/dist/leaflet.css";

import { searchEtcFare } from "@/app/(app)/etc/actions";
import { EtcBottomSheet, type SheetSnap } from "@/components/etc-bottom-sheet";
import { CONGESTION_COLOR, EtcFareResults } from "@/components/etc-fare-result";
import {
  buildDriveplazaUrl,
  ETC_CAR_TYPES,
  findSectionUsages,
  searchInterchanges,
  type EtcCarType,
  type Interchange,
} from "@/lib/etc/fare";
import type { FareResult } from "@/lib/etc/fare-result";
import { buildRoadGraph, traceRoad, type LatLon } from "@/lib/etc/route-path";
import {
  trafficTierFor,
  type TrafficKind,
  type TrafficResult,
  type TrafficTier,
} from "@/lib/etc/traffic";
import { formatCurrency } from "@/lib/fuel-display";
import { OSAKA_STATION_FALLBACK } from "@/lib/geolocation";

/** 画面へ渡す過去の明細。日付は表示用の文字列。 */
export type EtcFareUsage = { date: string; amount: number; section: string };

type Slot = "from" | "to";

/** これより広い範囲では IC が重なりすぎるので出さない。 */
const MIN_MARKER_ZOOM = 9;
const LABEL_ZOOM = 11;
const HISTORY_LIMIT = 5;
/** 高速道路の線と IC の丸の縁の色。 */
const HIGHWAY_COLOR = "#1d4ed8";
/** 検索欄と結果を左のパネルに並べる幅（Tailwind の lg）。 */
const DESKTOP_QUERY = "(min-width: 1024px)";
/** 左のパネルの幅（px）。地図のルートをパネルの右側に収めるのに使う。 */
const SIDE_PANEL_PX = 400;

/** 今の交通情報の線の色と凡例の名前。上り・下りは線を左右にずらして分ける。 */
const TRAFFIC_STYLE: Record<TrafficKind, { label: string; color: string }> = {
  jam: { label: "渋滞", color: "#dc2626" },
  closed: { label: "通行止", color: "#111827" },
  restricted: { label: "規制", color: "#d97706" },
};
/** 地図を開いている間、今の交通情報を取り直す間隔。サーバー側のキャッシュと同じ長さ。 */
const TRAFFIC_REFRESH_MS = 5 * 60_000;

const SLOT_STYLE: Record<Slot, { label: string; color: string }> = {
  from: { label: "出発IC", color: "#059669" },
  to: { label: "到着IC", color: "#dc2626" },
};

/** 読めなかったら空にする。OpenStreetMap から作った追加分は、無くても地図は使える。 */
async function fetchList<T>(url: string): Promise<T[]> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T[]) : [];
  } catch {
    return [];
  }
}

/** 読めない・認証切れなどは、すべて「取得できなかった」にする。 */
async function fetchTraffic(tier: TrafficTier): Promise<TrafficResult> {
  try {
    const response = await fetch(`/api/etc/traffic?tier=${tier}`);
    return response.ok ? ((await response.json()) as TrafficResult) : { ok: false };
  } catch {
    return { ok: false };
  }
}

const subscribeNothing = () => () => {};

/** サーバーの描画とハイドレーション中は false。 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
}

function localDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function subscribeDesktop(callback: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/**
 * 高速道路の全画面の地図と料金の検索（#430・#450）。上部の欄で IC を選んで検索し、
 * 結果は幅 1024px 以上（PC・横向きの iPad など）では左のパネル、それより狭い画面では下から出るハーフモーダルに出す。
 */
export function EtcFareSearch({ usages }: { usages: EtcFareUsage[] }) {
  const isDesktop = useIsDesktop();
  const [interchanges, setInterchanges] = useState<Interchange[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [from, setFrom] = useState<Interchange | null>(null);
  const [to, setTo] = useState<Interchange | null>(null);
  const [activeSlot, setActiveSlot] = useState<Slot>("from");
  // 名前を入力中の欄。入力中だけ欄に入力した文字を出し、それ以外は選んだ IC の名前を出す
  const [typingSlot, setTypingSlot] = useState<Slot | null>(null);
  const [query, setQuery] = useState("");
  const [departAt, setDepartAt] = useState(() => localDateTime(new Date()));
  // 初期値はブラウザの時刻。サーバーの時刻で描くと食い違うので、ハイドレーションが済むまで空欄にする
  const hydrated = useHydrated();
  const [carType, setCarType] = useState<EtcCarType>("0");
  // 検索した条件の URL を持ち、条件を変えたら古い結果を出さない
  const [fare, setFare] = useState<{ url: string; result: FareResult } | null>(null);
  // 地図に出すルート（結果の何番目か）
  const [routeIndex, setRouteIndex] = useState(0);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("half");
  // スマホで検索した後は、地図を広く見せるため検索欄をたたむ
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [searching, startSearch] = useTransition();

  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const [highways, setHighways] = useState<LatLon[][] | null>(null);
  const [trafficTier, setTrafficTier] = useState<TrafficTier>(() => trafficTierFor(10));
  const [traffic, setTraffic] = useState<{ tier: TrafficTier; result: TrafficResult } | null>(null);
  const [trafficTick, setTrafficTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const base = fetch("/data/interchanges.json").then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<Interchange[]>;
    });
    Promise.all([base, fetchList<Interchange>("/data/osm-interchanges.json")])
      .then(([list, extra]) => {
        if (!cancelled) setInterchanges([...list, ...extra]);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 路線の線は飾りなので、読めなくても何も出さず、背景も薄くしない（地図はそのまま使える）
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchList<LatLon[]>("/data/highways.json"),
      fetchList<LatLon[]>("/data/osm-roads.json"),
    ]).then(([lines, extra]) => {
      if (!cancelled && lines.length > 0) setHighways([...lines, ...extra]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let instance: LeafletMap | null = null;

    void import("leaflet").then((module) => {
      if (disposed || !containerRef.current) return;
      const L = "default" in module ? (module.default as typeof import("leaflet")) : module;
      leafletRef.current = L;
      // 拡大・縮小ボタンは右上に置く（左上は検索欄が覆う）。スマホは指でつまんで拡大する
      instance = L.map(containerRef.current, { preferCanvas: true, zoomControl: false }).setView(
        [OSAKA_STATION_FALLBACK.lat, OSAKA_STATION_FALLBACK.lon],
        10,
      );
      if (window.matchMedia(DESKTOP_QUERY).matches) {
        L.control.zoom({ position: "topright" }).addTo(instance);
      }
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ／ 高速道路・IC: <a href="https://nlftp.mlit.go.jp/ksj/">国土数値情報</a>（国土交通省）を加工、一部は OpenStreetMap（ODbL）',
        maxZoom: 19,
      }).addTo(instance);
      setMap(instance);

      navigator.geolocation?.getCurrentPosition(
        (position) => {
          if (!disposed) {
            instance?.setView([position.coords.latitude, position.coords.longitude], 10);
          }
        },
        undefined,
        { timeout: 8_000, maximumAge: 300_000 },
      );
    });

    return () => {
      disposed = true;
      instance?.remove();
      setMap(null);
    };
  }, []);

  const select = useCallback(
    (ic: Interchange) => {
      if (activeSlot === "from") {
        setFrom(ic);
        setActiveSlot("to");
      } else {
        setTo(ic);
      }
      setQuery("");
      setTypingSlot(null);
    },
    [activeSlot],
  );

  // 高速道路の線。IC の丸より下の専用の層に描き、押せないようにする
  useEffect(() => {
    const L = leafletRef.current;
    if (!map || !L || !highways) return;

    const pane = map.getPane("highways") ?? map.createPane("highways");
    pane.style.zIndex = "350";
    pane.style.pointerEvents = "none";
    const renderer = L.canvas({ pane: "highways" });
    const options = { renderer, interactive: false, opacity: 1 };
    const casing = L.polyline(highways, { ...options, color: "#ffffff" });
    const line = L.polyline(highways, { ...options, color: HIGHWAY_COLOR });
    const layer = L.layerGroup([casing, line]);

    const restyle = () => {
      const wide = map.getZoom() >= MIN_MARKER_ZOOM;
      casing.setStyle({ weight: wide ? 7 : 4 });
      line.setStyle({ weight: wide ? 3.5 : 2 });
    };
    restyle();
    layer.addTo(map);
    map.on("zoomend", restyle);

    return () => {
      map.off("zoomend", restyle);
      layer.remove();
      renderer.remove();
    };
  }, [map, highways]);

  // 縮尺に合うドラとらの段を追う（段ごとに上り・下りのずらし幅と線の細かさが違う）
  useEffect(() => {
    if (!map) return;
    const update = () => setTrafficTier(trafficTierFor(map.getZoom()));
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);

  // 開いている間は5分ごとに取り直す。画面が隠れている間は取らず、戻ったときに取り直す
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < TRAFFIC_REFRESH_MS) return;
      last = Date.now();
      setTrafficTick((tick) => tick + 1);
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // 表示範囲の IC だけを描き直す
  useEffect(() => {
    const L = leafletRef.current;
    if (!map || !L || !interchanges) return;

    const layer = L.layerGroup().addTo(map);

    const draw = () => {
      layer.clearLayers();
      const zoom = map.getZoom();
      setZoomedOut(zoom < MIN_MARKER_ZOOM);
      const bounds = map.getBounds().pad(0.1);

      for (const ic of interchanges) {
        const slot = ic === from ? "from" : ic === to ? "to" : null;
        if (!slot && (zoom < MIN_MARKER_ZOOM || !bounds.contains([ic.la, ic.lo]))) continue;

        // 引いた縮尺では丸が高速道路の線を隠すので小さくする
        const small = zoom < LABEL_ZOOM;
        const marker = L.circleMarker([ic.la, ic.lo], {
          radius: slot ? 11 : small ? 5 : 7,
          color: slot ? "#ffffff" : HIGHWAY_COLOR,
          weight: !slot && small ? 2 : 3,
          fillColor: slot ? SLOT_STYLE[slot].color : "#ffffff",
          fillOpacity: 1,
        }).on("click", () => select(ic));

        const label = document.createElement("span");
        label.textContent = ic.n;
        marker.bindTooltip(label, {
          permanent: Boolean(slot) || zoom >= LABEL_ZOOM,
          direction: "top",
          offset: [0, -6],
        });
        marker.addTo(layer);
      }
    };

    draw();
    map.on("moveend", draw);

    return () => {
      map.off("moveend", draw);
      layer.remove();
    };
  }, [map, interchanges, from, to, select]);

  const candidates = useMemo(
    () => (interchanges && typingSlot ? searchInterchanges(interchanges, query) : []),
    [interchanges, query, typingSlot],
  );

  const history = from && to ? findSectionUsages(usages, from, to) : [];
  const unnamed = [from, to].filter((ic): ic is Interchange => Boolean(ic && !ic.d));

  // ドラぷらでの名前が両方そろわなければ検索もリンクも出さない
  const names = from?.d && to?.d && from !== to ? { from: from.d, to: to.d } : null;
  const fareUrl = names ? buildDriveplazaUrl({ ...names, departAt, carType }) : null;
  const result = fare && fare.url === fareUrl ? fare.result : null;

  const routes = result?.ok ? result.routes : [];
  const route = routes[routeIndex]?.points.length > 1 ? routes[routeIndex] : null;
  const routeShown = Boolean(route);

  const roadGraph = useMemo(
    () => (highways && routeShown ? buildRoadGraph(highways) : null),
    [highways, routeShown],
  );

  // 地図のうち検索欄・結果に隠れない範囲へルートを収める
  const fitPadding = useMemo(() => {
    if (isDesktop) {
      return { topLeft: [SIDE_PANEL_PX + 56, 40] as [number, number], bottomRight: [40, 40] as [number, number] };
    }
    const bottom = typeof window === "undefined" ? 400 : Math.round(window.innerHeight * 0.5) + 24;
    return { topLeft: [24, 120] as [number, number], bottomRight: [24, bottom] as [number, number] };
  }, [isDesktop]);

  // 選んだルートを、高速道路の線と IC の丸の間の層に描く
  useEffect(() => {
    const L = leafletRef.current;
    if (!map || !L || !route) return;

    const pane = map.getPane("route") ?? map.createPane("route");
    pane.style.zIndex = "360";
    pane.style.pointerEvents = "none";
    const renderer = L.canvas({ pane: "route" });
    const options = { renderer, interactive: false, opacity: 1 };
    const layer = L.layerGroup().addTo(map);
    const lines = route.points.slice(0, -1).map((point, index) => {
      const next = route.points[index + 1];
      const from: LatLon = [point.lat, point.lon];
      const to: LatLon = [next.lat, next.lon];
      const traced =
        roadGraph && point.section ? traceRoad(roadGraph, from, to, point.section.km) : null;
      return {
        path: traced ?? [from, to],
        dashed: !traced,
        congested: point.section?.normalMinutes != null,
      };
    });

    for (const { path } of lines) {
      L.polyline(path, { ...options, color: "#ffffff", weight: 11 }).addTo(layer);
    }
    for (const { path, dashed, congested } of lines) {
      L.polyline(path, {
        ...options,
        color: congested ? CONGESTION_COLOR : HIGHWAY_COLOR,
        weight: 6,
        dashArray: dashed ? "6 10" : undefined,
      }).addTo(layer);
    }
    // 経由する JCT。出発と到着は IC の丸が示す
    for (const point of route.points.slice(1, -1)) {
      const label = document.createElement("span");
      label.textContent = point.name.normalize("NFKC");
      L.circleMarker([point.lat, point.lon], {
        ...options,
        radius: 5,
        color: HIGHWAY_COLOR,
        weight: 2,
        fillColor: "#ffffff",
        fillOpacity: 1,
      })
        .bindTooltip(label, { permanent: true, direction: "top" })
        .addTo(layer);
    }
    map.fitBounds(L.latLngBounds(lines.flatMap((line) => line.path)), {
      paddingTopLeft: fitPadding.topLeft,
      paddingBottomRight: fitPadding.bottomRight,
    });

    return () => {
      layer.remove();
      renderer.remove();
    };
  }, [map, route, roadGraph, fitPadding]);

  // 料金を検索していない間だけ、今の渋滞・通行止・規制を出す（検索結果ではルートの線を見せる）
  const showTraffic = !result;

  useEffect(() => {
    if (!showTraffic) return;
    let cancelled = false;
    const tier = trafficTier;
    void fetchTraffic(tier).then((next) => {
      if (!cancelled) setTraffic({ tier, result: next });
    });
    return () => {
      cancelled = true;
    };
  }, [showTraffic, trafficTier, trafficTick]);

  const trafficLines = showTraffic && traffic?.result.ok ? traffic.result.lines : null;

  // 今の交通情報の線。高速道路の線の上、ルートと IC の丸の下に描く。
  // 線はドラとらが上り・下りで左右にずらしてあるので、そのまま描けば向きごとに分かれる
  useEffect(() => {
    const L = leafletRef.current;
    if (!map || !L || !trafficLines) return;

    const pane = map.getPane("traffic") ?? map.createPane("traffic");
    pane.style.zIndex = "355";
    pane.style.pointerEvents = "none";
    const renderer = L.canvas({ pane: "traffic" });
    const lines = trafficLines.map((line) =>
      L.polyline(line.path, {
        renderer,
        interactive: false,
        opacity: 1,
        color: TRAFFIC_STYLE[line.kind].color,
        lineCap: "butt",
      }),
    );
    const layer = L.layerGroup(lines);

    const restyle = () => {
      const weight = map.getZoom() >= MIN_MARKER_ZOOM ? 4 : 3;
      for (const line of lines) line.setStyle({ weight });
    };
    restyle();
    layer.addTo(map);
    map.on("zoomend", restyle);

    return () => {
      map.off("zoomend", restyle);
      layer.remove();
      renderer.remove();
    };
  }, [map, trafficLines]);

  const trafficNote =
    showTraffic && traffic ? (
      traffic.result.ok ? (
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          {(Object.keys(TRAFFIC_STYLE) as TrafficKind[]).map((kind) => (
            <span key={kind} className="flex items-center gap-1">
              <span
                aria-hidden
                className="inline-block h-1 w-3.5 rounded-full"
                style={{ background: TRAFFIC_STYLE[kind].color }}
              />
              {TRAFFIC_STYLE[kind].label}
            </span>
          ))}
          <span className="text-muted">
            ドラとら {traffic.result.updatedAt.slice(11)}時点・上下線で左右に分けて表示
          </span>
        </p>
      ) : (
        <p className="text-muted">今の渋滞・通行止の情報を取得できませんでした。</p>
      )
    ) : null;

  const search = () => {
    if (!names || !fareUrl) return;
    startSearch(async () => {
      let next: FareResult;
      try {
        next = await searchEtcFare({
          ...names,
          departAt,
          carType,
        });
      } catch {
        next = { ok: false, message: "検索できませんでした。通信状態を確認してください。" };
      }
      setFare({ url: fareUrl, result: next });
      setRouteIndex(0);
      setSheetSnap("half");
      setPanelCollapsed(true);
    });
  };

  const pickFromSearch = (ic: Interchange) => {
    select(ic);
    // スマホのキーボードを閉じて地図を見せる
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    map?.setView([ic.la, ic.lo], Math.max(map.getZoom(), LABEL_ZOOM));
  };

  const hint = loadFailed
    ? null
    : !interchanges
      ? "ICの一覧を読み込んでいます..."
      : zoomedOut
        ? "地図を拡大するとICが出ます。"
        : `地図のICを押すと${SLOT_STYLE[activeSlot].label}に入ります。`;

  const collapsed = !isDesktop && panelCollapsed && Boolean(result);

  const closeLink = (
    <Link
      href="/etc"
      aria-label="地図を閉じて利用実績へ戻る"
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-background text-muted hover:text-foreground"
    >
      ×
    </Link>
  );

  const queryPanel = collapsed ? (
    <div className="flex items-center gap-2">
      {closeLink}
      <p className="min-w-0 flex-1 truncate text-sm font-bold">
        <span style={{ color: SLOT_STYLE.from.color }}>●</span> {from?.n} →{" "}
        <span style={{ color: SLOT_STYLE.to.color }}>●</span> {to?.n}
      </p>
      <button
        type="button"
        className="shrink-0 rounded-full border border-border bg-background px-3 py-1 text-xs"
        onClick={() => setPanelCollapsed(false)}
      >
        条件を変える
      </button>
    </div>
  ) : (
    <>
      <div className="mb-2 flex items-center gap-2">
        {closeLink}
        <h1 className="flex-1 text-base font-bold">料金を調べる</h1>
        {!isDesktop && result && (
          <button
            type="button"
            className="text-xs text-accent-text"
            onClick={() => setPanelCollapsed(true)}
          >
            たたむ
          </button>
        )}
      </div>

      <div className="flex items-stretch gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {(["from", "to"] as const).map((slot) => {
            const ic = slot === "from" ? from : to;
            const typing = typingSlot === slot;
            return (
              <label
                key={slot}
                className={`flex items-center gap-2.5 rounded-xl border bg-background px-3 py-1 ${activeSlot === slot ? "border-accent ring-1 ring-accent" : "border-border"}`}
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: SLOT_STYLE[slot].color }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] leading-tight text-muted">
                    {SLOT_STYLE[slot].label}
                    {ic && !typing && <span className="ml-2">{ic.r}</span>}
                  </span>
                  <input
                    type="search"
                    enterKeyHint="search"
                    className="block w-full min-w-0 bg-transparent text-base font-bold outline-none placeholder:font-normal placeholder:text-muted"
                    placeholder={ic?.n ?? "IC名を入力か地図で選ぶ"}
                    value={typing ? query : (ic?.n ?? "")}
                    onFocus={() => {
                      setActiveSlot(slot);
                      setTypingSlot(slot);
                      setQuery("");
                    }}
                    onBlur={() => setTypingSlot(null)}
                    onChange={(event) => {
                      setTypingSlot(slot);
                      setQuery(event.target.value);
                    }}
                  />
                </span>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="出発ICと到着ICを入れ替える"
          className="w-9 shrink-0 rounded-xl border border-border bg-background text-accent-text"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          ⇅
        </button>
      </div>

      {candidates.length > 0 && (
        <ul className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-background">
          {candidates.map((ic) => (
            <li key={`${ic.n}-${ic.la}-${ic.lo}`} className="border-t border-border first:border-t-0">
              <button
                type="button"
                className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted"
                // 欄のフォーカスが外れて候補が消える前に選ぶ
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pickFromSearch(ic)}
              >
                <span className="font-medium">{ic.n}</span>
                <span className="min-w-0 truncate text-xs text-muted">{ic.r}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <label className="flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1">
          <span className="text-muted">出発</span>
          <input
            type="datetime-local"
            aria-label="出発日時"
            className="bg-transparent outline-none [color-scheme:light_dark]"
            value={hydrated ? departAt : ""}
            onChange={(event) => setDepartAt(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1">
          <span className="text-muted">車種</span>
          <select
            aria-label="車種"
            className="bg-transparent outline-none"
            value={carType}
            onChange={(event) => setCarType(event.target.value as EtcCarType)}
          >
            {ETC_CAR_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        className="app-btn-primary mt-2.5 w-full"
        disabled={!names || searching}
        onClick={search}
      >
        {searching ? "調べています..." : "検索"}
      </button>
      {unnamed.length > 0 && (
        <p className="mt-2 text-xs text-amber-800 dark:text-amber-200">
          {unnamed.map((ic) => ic.n).join("・")}
          はドラぷらの名前と対応が取れていないため、料金を調べられません。別のICを選んでください。
        </p>
      )}
      {loadFailed && (
        <p className="app-alert-error mt-2">ICの一覧を読み込めませんでした。開き直してください。</p>
      )}
    </>
  );

  const historySection = from && to && (
    <section className="border-t border-border pt-3" aria-labelledby="etc-history-title">
      <h3 id="etc-history-title" className="text-sm font-bold">
        この区間の実績
      </h3>
      {history.length === 0 ? (
        <p className="mt-1 text-sm app-text-muted">この向きで走った明細はありません。</p>
      ) : (
        <>
          <p className="mt-1">
            <span className="text-xl font-bold">{formatCurrency(history[0].amount)}</span>
            <span className="ml-2 text-xs text-muted">直近の支払額</span>
          </p>
          <ul className="mt-1 divide-y divide-border text-sm">
            {history.slice(0, HISTORY_LIMIT).map((usage, index) => (
              <li key={index} className="flex items-baseline gap-3 py-1.5">
                <span className="shrink-0 text-muted">{usage.date}</span>
                <span className="min-w-0 flex-1 break-words">{usage.section}</span>
                <span className="shrink-0">{formatCurrency(usage.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );

  const results = result && fareUrl && (
    <EtcFareResults
      result={result}
      url={fareUrl}
      selected={routeIndex}
      onSelect={setRouteIndex}
    >
      {historySection}
    </EtcFareResults>
  );

  const panelClass =
    "rounded-2xl border border-border bg-surface/95 p-3 shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur";

  return (
    // isolate で Leaflet の z-index をこの画面に閉じ込める
    <div className="fixed inset-0 isolate z-40 bg-background">
      <div
        ref={containerRef}
        className={`absolute inset-0 ${highways ? "[&_.leaflet-tile-pane]:opacity-45 [&_.leaflet-tile-pane]:grayscale" : ""}`}
        aria-label="高速道路とICの地図"
      />

      {isDesktop ? (
        <div
          className="absolute top-4 bottom-4 left-4 z-[1100] flex flex-col gap-3"
          style={{ width: SIDE_PANEL_PX }}
        >
          <section className={`${panelClass} shrink-0`} aria-label="料金を調べる条件">
            {queryPanel}
            {hint && !result && <p className="mt-2 text-xs app-text-subtle">{hint}</p>}
            {trafficNote && <div className="mt-2 text-xs">{trafficNote}</div>}
          </section>
          {results && (
            <section
              className={`${panelClass} min-h-0 flex-1 overflow-y-auto`}
              aria-label="料金の検索結果"
              aria-live="polite"
            >
              {results}
            </section>
          )}
        </div>
      ) : (
        <>
          <section
            className={`${panelClass} absolute inset-x-2.5 top-[max(0.75rem,env(safe-area-inset-top))] z-[1200] max-h-[calc(100dvh-7rem)] overflow-y-auto`}
            aria-label="料金を調べる条件"
          >
            {queryPanel}
          </section>
          {results ? (
            <EtcBottomSheet snap={sheetSnap} onSnapChange={setSheetSnap} label="料金の検索結果">
              <div aria-live="polite">{results}</div>
              {/* 地図の右下の出典はハーフモーダルに隠れるので、ここにも書く */}
              <p className="mt-2 text-[10px] app-text-subtle">
                地図: © OpenStreetMap ／ 高速道路・IC: 国土数値情報（国土交通省）を加工、一部は
                OpenStreetMap（ODbL）
              </p>
            </EtcBottomSheet>
          ) : (
            (hint || trafficNote) && (
              <div className="absolute right-2.5 bottom-[max(3rem,calc(env(safe-area-inset-bottom)+2rem))] left-2.5 z-[1100] flex pointer-events-none flex-col items-start gap-1.5 text-xs">
                {trafficNote && (
                  <div className="rounded-xl border border-border bg-surface/95 px-3 py-1 shadow">
                    {trafficNote}
                  </div>
                )}
                {hint && (
                  <p className="rounded-full border border-border bg-surface/95 px-3 py-1 shadow">
                    {hint}
                  </p>
                )}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
