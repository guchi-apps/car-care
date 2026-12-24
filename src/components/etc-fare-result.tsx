import type { ReactNode } from "react";

import type { FareResult, FareRoute } from "@/lib/etc/fare-result";
import { congestionMinutes, roadLabel, routeRoads } from "@/lib/etc/route-summary";
import { formatCurrency } from "@/lib/fuel-display";

const price = (value: number | null) => (value === null ? "－" : formatCurrency(value));

/** 渋滞が予測される区間の色。地図の線と合わせる。 */
export const CONGESTION_COLOR = "#e8590c";

const WARN_TAG =
  "rounded bg-orange-100 px-1.5 py-0.5 text-[11px] text-orange-800 dark:bg-orange-950 dark:text-orange-200";
const OK_TAG =
  "rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";

function CongestionTag({ route, short = false }: { route: FareRoute; short?: boolean }) {
  const extra = congestionMinutes(route);
  const congested = route.points.some((point) => point.section?.normalMinutes != null);
  const prefix = short ? "渋滞" : "渋滞の予測";
  if (extra > 0) return <span className={WARN_TAG}>{prefix} +{extra}分</span>;
  if (congested) return <span className={WARN_TAG}>{prefix}あり</span>;
  return <span className={OK_TAG}>{prefix}なし</span>;
}

function RouteDetail({ route }: { route: FareRoute }) {
  const forecast =
    route.points.find((point) => point.section?.normalMinutes != null)?.forecastUrl ??
    route.points[0]?.forecastUrl;

  return (
    <div className="mt-2 text-sm">
      <ol>
        {route.points.map((point, index) => (
          <li key={index}>
            <p className="font-medium">
              {index === 0 && <span className="mr-1 text-xs text-muted">出発</span>}
              {index === route.points.length - 1 && (
                <span className="mr-1 text-xs text-muted">到着</span>
              )}
              {point.name.normalize("NFKC")}
            </p>
            {point.section && (
              <div className="my-1 ml-4 flex flex-wrap gap-x-3 rounded-lg bg-surface-muted px-3 py-1.5 text-xs app-text-muted">
                <span>{roadLabel(point.section.road)}</span>
                <span>{point.section.distance}</span>
                <span>{point.section.minutes}分</span>
                {point.section.normalMinutes !== null && (
                  <span className={WARN_TAG}>渋滞（通常{point.section.normalMinutes}分）</span>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {forecast && (
          <a className="text-accent-text" href={forecast} target="_blank" rel="noopener noreferrer">
            渋滞予測（ドラとら） ↗
          </a>
        )}
        <a
          className="text-accent-text"
          href="https://www.drivetraffic.jp/"
          target="_blank"
          rel="noopener noreferrer"
        >
          今の交通情報 ↗
        </a>
      </p>
    </div>
  );
}

/** 料金の検索結果（#450）。ルートを横に並べて選び、選んだルートの内訳を下に出す。 */
export function EtcFareResults({
  result,
  url,
  selected,
  onSelect,
  children,
}: {
  result: FareResult;
  url: string;
  selected: number;
  onSelect: (index: number) => void;
  /** 内訳の後ろに置くもの（この区間の実績など）。 */
  children?: ReactNode;
}) {
  const route = result.ok ? result.routes[selected] : null;
  const roads = route ? routeRoads(route.points) : [];

  return (
    <div className="space-y-3 pb-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="app-section-title">検索結果</h2>
        {result.ok && result.title && <p className="text-xs app-text-muted">{result.title}</p>}
      </div>
      {result.ok ? (
        <>
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${Math.min(result.routes.length, 3)}, minmax(0, 1fr))` }}
            role="group"
            aria-label="ルート"
          >
            {result.routes.map((item, index) => {
              const active = index === selected;
              return (
                <button
                  key={index}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(index)}
                  className={`min-w-0 rounded-xl border p-2 text-left ${active ? "border-accent bg-surface-muted ring-1 ring-accent" : "border-border"}`}
                >
                  <span className="flex items-center gap-1.5 text-xs text-muted">
                    <span
                      className={`inline-grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${active ? "bg-blue-700" : "bg-slate-500"}`}
                    >
                      {index + 1}
                    </span>
                    <span className="truncate">{item.time}</span>
                  </span>
                  <span className="mt-0.5 block text-lg leading-tight font-bold">
                    <span className="mr-1 text-xs font-normal">ETC</span>
                    {price(item.etc)}
                  </span>
                  <span className="mt-1 block">
                    <CongestionTag route={item} short />
                  </span>
                </button>
              );
            })}
          </div>

          {route && (
            <div>
              {roads.length > 0 && <p className="text-sm font-bold">{roads.join(" → ")}</p>}
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs">
                <dt className="app-text-muted">距離</dt>
                <dd>{route.distance}</dd>
                <dt className="app-text-muted">通常料金</dt>
                <dd>{price(route.normal)}</dd>
                <dt className="app-text-muted">ETC2.0</dt>
                <dd>{price(route.etc2)}</dd>
              </dl>
              {route.points.length > 1 ? (
                <RouteDetail route={route} />
              ) : (
                <p className="mt-2 text-xs app-text-subtle">このルートは経由地点を読み取れませんでした。</p>
              )}
            </div>
          )}
          {children}
          <details className="text-xs app-text-subtle">
            <summary className="cursor-pointer">料金と時間の前提</summary>
            <p className="mt-1">
              時間は出発日時の渋滞予測を含みます。地図の経路は目安で、点線は道路の形が分からない区間です。
              料金はドラぷら（NEXCO東日本）の検索結果です。深夜・休日などの割引の条件はドラぷらで確認できます。
            </p>
          </details>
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
    </div>
  );
}
