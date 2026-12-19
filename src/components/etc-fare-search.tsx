"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Map as LeafletMap } from "leaflet";

import "leaflet/dist/leaflet.css";

import { searchEtcFare } from "@/app/(app)/etc/actions";
import {
  buildDriveplazaUrl,
  ETC_CAR_TYPES,
  findSectionUsages,
  searchInterchanges,
  type EtcCarType,
  type Interchange,
} from "@/lib/etc/fare";
import type { FareResult } from "@/lib/etc/fare-result";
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

const SLOT_STYLE: Record<Slot, { label: string; color: string }> = {
  from: { label: "出発IC", color: "#059669" },
  to: { label: "到着IC", color: "#dc2626" },
};

function localDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EtcFareSearch({ usages }: { usages: EtcFareUsage[] }) {
  const [interchanges, setInterchanges] = useState<Interchange[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [from, setFrom] = useState<Interchange | null>(null);
  const [to, setTo] = useState<Interchange | null>(null);
  const [activeSlot, setActiveSlot] = useState<Slot>("from");
  const [query, setQuery] = useState("");
  const [departAt, setDepartAt] = useState(() => localDateTime(new Date()));
  const [carType, setCarType] = useState<EtcCarType>("0");
  // 検索した条件の URL を持ち、条件を変えたら古い結果を出さない
  const [fare, setFare] = useState<{ url: string; result: FareResult } | null>(null);
  const [searching, startSearch] = useTransition();

  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const [highways, setHighways] = useState<[number, number][][] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/interchanges.json")
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Interchange[]>;
      })
      .then((list) => {
        if (!cancelled) setInterchanges(list);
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
    fetch("/data/highways.json")
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<[number, number][][]>;
      })
      .then((lines) => {
        if (!cancelled) setHighways(lines);
      })
      .catch(() => {});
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
      instance = L.map(containerRef.current, { preferCanvas: true }).setView(
        [OSAKA_STATION_FALLBACK.lat, OSAKA_STATION_FALLBACK.lon],
        10,
      );
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ／ 高速道路・IC: <a href="https://nlftp.mlit.go.jp/ksj/">国土数値情報</a>（国土交通省）を加工',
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
    () => (interchanges ? searchInterchanges(interchanges, query) : []),
    [interchanges, query],
  );

  const history = from && to ? findSectionUsages(usages, from, to) : [];
  const unnamed = [from, to].filter((ic): ic is Interchange => Boolean(ic && !ic.d));

  // ドラぷらでの名前が両方そろわなければ検索もリンクも出さない
  const names = from?.d && to?.d && from !== to ? { from: from.d, to: to.d } : null;
  const fareUrl = names ? buildDriveplazaUrl({ ...names, departAt, carType }) : null;
  const result = fare && fare.url === fareUrl ? fare.result : null;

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
    });
  };

  const pickFromSearch = (ic: Interchange) => {
    select(ic);
    map?.setView([ic.la, ic.lo], Math.max(map.getZoom(), LABEL_ZOOM));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="space-y-2">
        <div className="relative">
          <input
            type="search"
            className="app-input"
            placeholder="IC名で探す"
            aria-label={`IC名で探す（${SLOT_STYLE[activeSlot].label}に入ります）`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {candidates.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-border bg-surface shadow-lg">
              {candidates.map((ic) => (
                <li key={`${ic.n}-${ic.la}-${ic.lo}`}>
                  <button
                    type="button"
                    className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted"
                    onClick={() => pickFromSearch(ic)}
                  >
                    <span className="font-medium">{ic.n}</span>
                    <span className="min-w-0 truncate text-xs text-muted">{ic.r}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* isolate で Leaflet の z-index をこの枠に閉じ込め、下部メニューより手前に出ないようにする */}
        <div
          className={`relative isolate z-0 h-80 overflow-hidden rounded-xl border border-border sm:h-96 lg:h-[36rem] ${highways ? "[&_.leaflet-tile-pane]:opacity-45 [&_.leaflet-tile-pane]:grayscale" : ""}`}
        >
          <div ref={containerRef} className="h-full w-full" aria-label="ICを選ぶ地図" />
        </div>
        {loadFailed ? (
          <p className="app-alert-error">ICの一覧を読み込めませんでした。開き直してください。</p>
        ) : (
          <p className="text-xs app-text-subtle">
            {!interchanges
              ? "ICの一覧を読み込んでいます..."
              : zoomedOut
                ? "地図を拡大するとICが出ます。"
                : `地図のICを押すと${SLOT_STYLE[activeSlot].label}に入ります。`}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <section className="app-card space-y-3" aria-label="料金を調べる条件">
          {(["from", "to"] as const).map((slot) => {
            const ic = slot === "from" ? from : to;
            return (
              <button
                key={slot}
                type="button"
                aria-pressed={activeSlot === slot}
                onClick={() => setActiveSlot(slot)}
                className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left ${activeSlot === slot ? "border-accent ring-1 ring-accent" : "border-border"}`}
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: SLOT_STYLE[slot].color }}
                />
                <span className="min-w-0">
                  <span className="block text-xs text-muted">{SLOT_STYLE[slot].label}</span>
                  {ic ? (
                    <span className="block font-semibold">
                      {ic.n}
                      <span className="ml-2 text-xs font-normal text-muted">{ic.r}</span>
                    </span>
                  ) : (
                    <span className="block text-muted">地図のICを選ぶ</span>
                  )}
                </span>
              </button>
            );
          })}

          <div className="flex justify-end">
            <button
              type="button"
              className="text-sm text-accent-text"
              onClick={() => {
                setFrom(to);
                setTo(from);
              }}
            >
              ⇅ 入れ替え
            </button>
          </div>

          <label className="block">
            <span className="app-label">出発日時</span>
            <input
              type="datetime-local"
              className="app-input app-input-date"
              value={departAt}
              onChange={(event) => setDepartAt(event.target.value)}
            />
          </label>
          <label className="block">
            <span className="app-label">車種</span>
            <select
              className="app-input"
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

          <button
            type="button"
            className="app-btn-primary w-full"
            disabled={!names || searching}
            onClick={search}
          >
            {searching ? "調べています..." : "料金を調べる"}
          </button>
          <p className="text-xs app-text-subtle">
            料金はドラぷら（NEXCO東日本）の検索結果です。深夜・休日などの割引の条件はドラぷらで確認できます。
          </p>
          {unnamed.length > 0 && (
            <p className="text-xs text-amber-800 dark:text-amber-200">
              {unnamed.map((ic) => ic.n).join("・")}
              はドラぷらの名前と対応が取れていないため、料金を調べられません。別のICを選んでください。
            </p>
          )}
        </section>

        <div aria-live="polite">
          {result && fareUrl && <FareResultCard result={result} url={fareUrl} />}
        </div>

        {from && to && (
          <section className="app-card" aria-labelledby="etc-history-title">
            <h2 id="etc-history-title" className="app-section-title">
              この区間の実績
            </h2>
            {history.length === 0 ? (
              <p className="mt-1 text-sm app-text-muted">
                この向きで走った明細はありません。
              </p>
            ) : (
              <>
                <p className="mt-1">
                  <span className="text-2xl font-bold">{formatCurrency(history[0].amount)}</span>
                  <span className="ml-2 text-xs text-muted">直近の支払額</span>
                </p>
                <ul className="mt-2 divide-y divide-border text-sm">
                  {history.slice(0, HISTORY_LIMIT).map((usage, index) => (
                    <li key={index} className="flex items-baseline gap-3 py-2">
                      <span className="shrink-0 text-muted">{usage.date}</span>
                      <span className="min-w-0 flex-1 break-words">{usage.section}</span>
                      <span className="shrink-0">{formatCurrency(usage.amount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

const price = (value: number | null) => (value === null ? "－" : formatCurrency(value));

function FareResultCard({ result, url }: { result: FareResult; url: string }) {
  return (
    <section className="app-card space-y-2" aria-labelledby="etc-fare-title">
      <h2 id="etc-fare-title" className="app-section-title">
        料金の検索結果
      </h2>
      {result.ok ? (
        <>
          {result.title && <p className="text-xs app-text-muted">{result.title}</p>}
          <ol className="divide-y divide-border">
            {result.routes.map((route, index) => (
              <li key={index} className="py-2">
                <p className="text-xs text-muted">
                  ルート{index + 1}・{route.time}・{route.distance}
                </p>
                <p>
                  <span className="text-2xl font-bold">{price(route.etc)}</span>
                  <span className="ml-2 text-xs text-muted">ETC料金</span>
                </p>
                <p className="text-sm app-text-muted">
                  通常 {price(route.normal)}・ETC2.0 {price(route.etc2)}
                </p>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="app-alert-error whitespace-pre-line">{result.message}</p>
      )}
      <a
        className="block text-sm text-accent-text"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        ドラぷらで詳しく見る ↗
      </a>
    </section>
  );
}
