import type { ReactNode } from "react";

import {
  formatFuelEfficiency,
  formatSignedDiff,
} from "@/lib/fuel-display";
import type { FuelDashboardStats } from "@/lib/fuel-stats";
import { formatDateForInput } from "@/lib/vehicle-display";

import { FuelEfficiencyTrendChart } from "@/components/fuel-efficiency-trend-chart";
import { FuelPriceTrendChart } from "@/components/fuel-price-trend-chart";

type FuelSummaryProps = {
  stats: FuelDashboardStats;
};

function formatOneDecimal(value: number): string {
  return value.toLocaleString("ja-JP", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function FuelSummaryMetric({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: string | null;
  unit?: string;
  hint: ReactNode;
}) {
  return (
    <div className="min-w-0 bg-surface p-4">
      <p className="text-xs font-medium tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
        {value ?? "—"}
        {value !== null && unit && (
          <span className="ml-1 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {unit}
          </span>
        )}
      </p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function DiffHint({
  prefix,
  diff,
  fractionDigits,
  unit,
  higherIsBetter,
}: {
  prefix: string;
  diff: number;
  fractionDigits: number;
  unit: string;
  higherIsBetter: boolean;
}) {
  const { text, direction } = formatSignedDiff(diff, fractionDigits);
  const tone =
    direction === 0
      ? ""
      : direction > 0 === higherIsBetter
        ? "text-emerald-700 dark:text-emerald-400"
        : "text-red-700 dark:text-red-400";

  return (
    <>
      {prefix}{" "}
      <span className={`font-bold ${tone}`}>
        {text}
        {unit}
      </span>
    </>
  );
}

export function FuelSummary({ stats }: FuelSummaryProps) {
  const {
    latestEfficiency,
    efficiencyDiffFromAverage,
    latestPricePerLiter,
    priceDiffFromPrevious,
    totalOdometerKm,
    latestFillDate,
    daysSinceLatestFill,
  } = stats;
  const fillDateParts = latestFillDate
    ? formatDateForInput(latestFillDate).split("-").map(Number)
    : null;

  return (
    <section className="app-card overflow-hidden p-0">
      {/* 区切り線は gap から下地の色を見せて引く。2列と4列のどちらでも崩れない */}
      <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
        <FuelSummaryMetric
          label="直近の燃費"
          value={
            latestEfficiency !== null
              ? formatOneDecimal(latestEfficiency)
              : null
          }
          unit="km/L"
          hint={
            efficiencyDiffFromAverage !== null ? (
              <DiffHint
                prefix="平均より"
                diff={efficiencyDiffFromAverage}
                fractionDigits={1}
                unit=" km/L"
                higherIsBetter
              />
            ) : latestEfficiency !== null ? (
              "満タン給油ベース"
            ) : (
              "満タン給油の記録が必要"
            )
          }
        />
        <FuelSummaryMetric
          label="直近の単価"
          value={
            latestPricePerLiter !== null
              ? `¥${latestPricePerLiter.toLocaleString("ja-JP")}`
              : null
          }
          unit="/L"
          hint={
            priceDiffFromPrevious !== null ? (
              <DiffHint
                prefix="前回より"
                diff={priceDiffFromPrevious}
                fractionDigits={0}
                unit="円"
                higherIsBetter={false}
              />
            ) : latestPricePerLiter !== null ? (
              "比較する前回の給油なし"
            ) : (
              "給油記録が必要"
            )
          }
        />
        <FuelSummaryMetric
          label="総走行距離"
          value={
            totalOdometerKm !== null
              ? totalOdometerKm.toLocaleString("ja-JP")
              : null
          }
          unit="km"
          hint={
            totalOdometerKm === null
              ? "登録時走行距離または給油記録が必要"
              : stats.logCount > 0
                ? "最新のオドメーター"
                : "登録時の走行距離"
          }
        />
        <FuelSummaryMetric
          label="前回の給油"
          value={
            fillDateParts ? `${fillDateParts[1]}月${fillDateParts[2]}日` : null
          }
          hint={
            fillDateParts && daysSinceLatestFill !== null
              ? [
                  `${fillDateParts[0]}年`,
                  daysSinceLatestFill === 0
                    ? "今日"
                    : daysSinceLatestFill > 0
                      ? `${daysSinceLatestFill}日前`
                      : null,
                ]
                  .filter(Boolean)
                  .join("・")
              : "給油記録が必要"
          }
        />
      </div>
    </section>
  );
}

type FuelDashboardProps = {
  stats: FuelDashboardStats;
};

export function FuelDashboard({ stats }: FuelDashboardProps) {
  return (
    <section className="space-y-4">
      <div className="app-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            燃費
          </h3>
          {stats.averageEfficiency !== null && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span
                aria-hidden="true"
                className="w-5 border-t-2 border-dashed border-slate-500 dark:border-slate-400"
              />
              平均 {formatFuelEfficiency(stats.averageEfficiency)}
            </p>
          )}
        </div>
        <div className="mt-4">
          <FuelEfficiencyTrendChart
            efficiencyHistory={stats.efficiencyHistory.map((point) => ({
              date: point.date.toISOString(),
              kmPerLiter: point.kmPerLiter,
              distanceKm: point.distanceKm,
            }))}
            averageEfficiency={stats.averageEfficiency}
          />
        </div>
      </div>

      <div className="app-card p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          ガソリン単価
        </h3>
        <div className="mt-4">
          <FuelPriceTrendChart
            priceTrend={stats.priceTrend.map((point) => ({
              date: point.date.toISOString(),
              pricePerLiter: point.pricePerLiter,
            }))}
          />
        </div>
      </div>
    </section>
  );
}
