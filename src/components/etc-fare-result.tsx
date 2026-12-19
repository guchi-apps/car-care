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

function CongestionTag({ route }: { route: FareRoute }) {
  const extra = congestionMinutes(route);
  const congested = route.points.some((point) => point.section?.normalMinutes != null);
  if (extra > 0) return <span className={WARN_TAG}>渋滞の予測 +{extra}分</span>;
  if (congested) return <span className={WARN_TAG}>渋滞の予測あり</span>;
  return <span className={OK_TAG}>渋滞の予測なし</span>;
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
              <p
                className="my-1 ml-1 border-l-4 border-blue-700 py-1 pl-3 text-xs app-text-muted"
                style={
                  point.section.normalMinutes === null
                    ? undefined
                    : { borderColor: CONGESTION_COLOR }
                }
              >
                {roadLabel(point.section.road)} {point.section.distance}・{point.section.minutes}分
                {point.section.normalMinutes !== null && (
                  <span className={`ml-1 ${WARN_TAG}`}>
                    渋滞（通常{point.section.normalMinutes}分）
                  </span>
                )}
              </p>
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

export function EtcFareResultCard({
  result,
  url,
  selected,
  onSelect,
}: {
  result: FareResult;
  url: string;
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <section className="app-card space-y-2" aria-labelledby="etc-fare-title">
      <h2 id="etc-fare-title" className="app-section-title">
        料金の検索結果
      </h2>
      {result.ok ? (
        <>
          {result.title && <p className="text-xs app-text-muted">{result.title}</p>}
          <ol className="space-y-2">
            {result.routes.map((route, index) => {
              const mappable = route.points.length > 1;
              const active = mappable && index === selected;
              const roads = routeRoads(route.points);
              return (
                <li
                  key={index}
                  className={`rounded-lg border p-3 ${active ? "border-accent ring-1 ring-accent" : "border-border"}`}
                >
                  <button
                    type="button"
                    className="block w-full text-left"
                    aria-pressed={active}
                    disabled={!mappable}
                    onClick={() => onSelect(index)}
                  >
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                      ルート{index + 1}・{route.time}・{route.distance}
                      <CongestionTag route={route} />
                    </span>
                    {roads.length > 0 && (
                      <span className="mt-1 block text-sm font-bold">{roads.join(" → ")}</span>
                    )}
                    <span className="block">
                      <span className="text-2xl font-bold">{price(route.etc)}</span>
                      <span className="ml-2 text-xs text-muted">ETC料金</span>
                    </span>
                    <span className="block text-sm app-text-muted">
                      通常 {price(route.normal)}・ETC2.0 {price(route.etc2)}
                    </span>
                    {mappable && (
                      <span className="block text-right text-xs text-accent-text">
                        {active ? "地図に表示中" : "地図に表示 ▸"}
                      </span>
                    )}
                  </button>
                  {active && <RouteDetail route={route} />}
                </li>
              );
            })}
          </ol>
          <p className="text-xs app-text-subtle">
            時間は出発日時の渋滞予測を含みます。地図の経路は目安で、点線は道路の形が分からない区間です。
          </p>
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
