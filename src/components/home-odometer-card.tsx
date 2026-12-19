"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import {
  createOdometerReadingAction,
  type OdometerActionState,
} from "@/app/(app)/vehicles/odometer-actions";
import { AppIconBadge } from "@/components/app-icon";
import { MAX_DISTANCE_KM, MAX_ODOMETER } from "@/lib/fuel-constants";
import {
  odometerFromLastFuel,
  type OdometerDelta,
  type OdometerSummary,
} from "@/lib/odometer-summary";

const initialState: OdometerActionState = { ok: false };

const monthDayFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
});

const km = (value: number) => value.toLocaleString("ja-JP");

function daysAgoLabel(days: number) {
  if (days <= 0) return "今日";
  if (days === 1) return "昨日";
  return `${days}日前`;
}

function DeltaStat({
  label,
  delta,
  className = "",
}: {
  label: string;
  delta: OdometerDelta;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-border bg-surface-muted px-3 py-2.5 ${className}`}
    >
      <p className="text-xs app-text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-bold tabular-nums">
        {delta.km != null ? `+${km(delta.km)} km` : "—"}
      </p>
      <p className="mt-0.5 text-xs app-text-subtle">
        {monthDayFormat.format(delta.date)}
        {delta.odometer != null && ` ${km(delta.odometer)} km`}
      </p>
    </div>
  );
}

type HomeOdometerCardProps = {
  vehicleId: string;
  vehicleName: string;
  summary: OdometerSummary;
};

const INPUT_MODES = [
  { value: "meter", label: "今のメーター値" },
  { value: "distance", label: "前回の給油からの距離" },
] as const;

type InputMode = (typeof INPUT_MODES)[number]["value"];

/**
 * ホームの「走行距離」カード（#376）。今のメーター値か、前回の給油からの距離（#458）を
 * その場で記録する。
 */
export function HomeOdometerCard({
  vehicleId,
  vehicleName,
  summary,
}: HomeOdometerCardProps) {
  const boundAction = createOdometerReadingAction.bind(null, vehicleId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  const [mode, setMode] = useState<InputMode>("distance");
  const [distance, setDistance] = useState("");
  const [seenResetToken, setSeenResetToken] = useState(state.resetToken);

  // 保存できたら距離の欄を空にする（制御している欄は form.reset() では消えない）
  if (state.resetToken !== seenResetToken) {
    setSeenResetToken(state.resetToken);
    setDistance("");
  }

  const baseOdometer = summary.sinceLastFuel?.odometer ?? null;
  // 給油記録が消えるなどで基準が無くなったら、メーター値の入力へ戻す
  const byDistance = mode === "distance" && baseOdometer != null;
  const distanceKm = Number(distance);
  const calculatedKm =
    baseOdometer != null && distanceKm > 0 && distanceKm <= MAX_DISTANCE_KM
      ? odometerFromLastFuel(baseOdometer, distanceKm)
      : null;

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok, state.resetToken]);

  const { currentKm, currentDate, daysSinceCurrent, isStale } = summary;

  return (
    <section className="app-card" aria-labelledby="home-odometer-title">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AppIconBadge name="gauge" tone="sky" />
          <div className="min-w-0">
            <h2 id="home-odometer-title" className="app-section-title">
              走行距離
            </h2>
            <p className="mt-0.5 truncate text-sm app-text-subtle">{vehicleName}</p>
          </div>
        </div>
        <Link
          href={`/vehicles/${vehicleId}#odometer-readings`}
          className="app-btn-secondary shrink-0 text-sm"
        >
          履歴
        </Link>
      </div>

      <div className="mt-4">
        {currentKm != null ? (
          <>
            <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
              {km(currentKm)}
              <span className="ml-1 text-base font-semibold app-text-muted">km</span>
            </p>
            <p className="mt-1 text-sm app-text-muted">
              {currentDate && daysSinceCurrent != null
                ? `${monthDayFormat.format(currentDate)}（${daysAgoLabel(daysSinceCurrent)}）の値`
                : "給油記録からの推定"}
              {isStale && (
                <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  しばらく記録なし
                </span>
              )}
            </p>
          </>
        ) : (
          <p className="text-sm app-text-muted">
            まだ走行距離が分かる記録がありません。今のメーター値を入れてみましょう。
          </p>
        )}
      </div>

      {(summary.sinceLastFuel ||
        summary.sinceLastReading ||
        summary.thisMonthKm != null) && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {summary.sinceLastFuel && (
            <DeltaStat label="前回の給油から" delta={summary.sinceLastFuel} />
          )}
          {summary.sinceLastReading && (
            <DeltaStat label="前回の記録から" delta={summary.sinceLastReading} />
          )}
          {summary.thisMonthKm != null && (
            <div className="hidden rounded-xl border border-border bg-surface-muted px-3 py-2.5 sm:block">
              <p className="text-xs app-text-muted">今月の走行</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">
                +{km(summary.thisMonthKm)} km
              </p>
              <p className="mt-0.5 text-xs app-text-subtle">月初から</p>
            </div>
          )}
        </div>
      )}

      <form ref={formRef} action={formAction} className="mt-4">
        <div
          role="group"
          aria-label="入力のしかた"
          className="mb-2 grid grid-cols-[1fr_1.4fr] gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900"
        >
          {INPUT_MODES.map((option) => {
            const selected = (option.value === "distance") === byDistance;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                disabled={option.value === "distance" && baseOdometer == null}
                onClick={() => setMode(option.value)}
                className={`min-h-11 rounded-lg px-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
                  selected
                    ? "bg-surface font-semibold shadow-sm"
                    : "app-text-muted"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <label htmlFor="home-odometer-input" className="sr-only">
          {byDistance ? "前回の給油からの距離（km）" : "今のメーター値（km）"}
        </label>
        <div className="flex items-stretch gap-2">
          <div className="relative min-w-0 flex-1">
            {byDistance ? (
              <input
                key="distance"
                id="home-odometer-input"
                name="distanceSinceFuel"
                type="text"
                inputMode="decimal"
                pattern="[0-9]+(\.[0-9])?"
                title="小数点1桁までの数値"
                required
                value={distance}
                onChange={(event) => setDistance(event.target.value)}
                placeholder="例: 128.4"
                className="app-input mt-0 pr-10"
              />
            ) : (
              <input
                key="meter"
                id="home-odometer-input"
                name="odometer"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_ODOMETER}
                step={1}
                required
                placeholder="今のメーター値"
                className="app-input mt-0 pr-10"
              />
            )}
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm app-text-subtle">
              km
            </span>
          </div>
          <button type="submit" disabled={pending} className="app-btn-primary shrink-0">
            {pending ? "記録中…" : "記録する"}
          </button>
        </div>
        {byDistance && calculatedKm != null && (
          <p className="mt-1.5 text-sm" aria-live="polite">
            記録されるメーター値{" "}
            <span className="font-bold tabular-nums">{km(calculatedKm)} km</span>
          </p>
        )}
        <p className="mt-1.5 text-xs app-text-subtle">
          {byDistance && summary.sinceLastFuel
            ? `${monthDayFormat.format(summary.sinceLastFuel.date)}の給油時 ${km(baseOdometer)} km に足して、今日の日付で記録します`
            : "今日の日付で記録します（別の日付は履歴から入れられます）"}
        </p>
        {baseOdometer == null && (
          <p className="mt-1 text-xs app-text-subtle">
            {summary.sinceLastFuel
              ? "直近の給油に総走行距離が無いため、距離では入力できません"
              : "給油を記録すると、前回の給油からの距離でも入力できます"}
          </p>
        )}
        <div aria-live="polite">
          {state.error && <p className="app-alert-error mt-2">{state.error}</p>}
          {state.ok && state.warning && (
            <p className="app-alert-error mt-2">{state.warning}</p>
          )}
          {state.ok && !state.warning && (
            <p className="app-alert-success mt-2">
              {state.odometer != null
                ? `${km(state.odometer)} km で記録しました`
                : "記録しました"}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
