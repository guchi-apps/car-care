import { formatDateJa, formatOdometer } from "@/lib/vehicle-display";
import {
  formatMaintenanceIntervalDays,
  formatMaintenanceIntervalKm,
  formatMaintenanceRemainingDays,
  formatMaintenanceRemainingKm,
} from "@/lib/maintenance-display";
import type { MaintenanceScheduleItem } from "@/lib/maintenance-stats";

type MaintenanceSchedulePanelProps = {
  schedule: MaintenanceScheduleItem[];
  currentOdometerKm: number | null;
};

// 区切り線は gap から下地の色を見せて引く。余った幅はマスが伸びて埋めるので、件数が半端でも崩れない。
const cellClass =
  "min-w-0 flex-[1_1_calc(50%-1px)] bg-surface p-4 lg:flex-[1_1_calc(25%-1px)]";
const labelClass = "text-xs font-medium tracking-wide break-words text-slate-500";
const valueClass = "mt-2 text-xl font-bold tabular-nums sm:text-2xl";
const unitClass = "text-sm font-semibold text-slate-600 dark:text-slate-300";
const overdueClass = "text-red-700 dark:text-red-400";

/** 「あと 6,800 km」「超過 3 日」の数値だけを大きく出す。 */
function RemainingValue({ label, overdue }: { label: string; overdue: boolean }) {
  const [prefix, amount, unit] = label.split(" ");

  return (
    <p
      className={`${valueClass} ${overdue ? overdueClass : "text-slate-900 dark:text-slate-100"}`}
    >
      <span className={`mr-1 ${overdue ? "text-sm font-semibold" : unitClass}`}>
        {prefix}
      </span>
      {amount}
      <span className={`ml-1 ${overdue ? "text-sm font-semibold" : unitClass}`}>
        {unit}
      </span>
    </p>
  );
}

function ScheduleCell({ item }: { item: MaintenanceScheduleItem }) {
  const remaining = [
    item.remainingKm != null && {
      label: formatMaintenanceRemainingKm(item.remainingKm),
      overdue: item.isOverdueKm,
    },
    item.remainingDays != null && {
      label: formatMaintenanceRemainingDays(item.remainingDays),
      overdue: item.isOverdueDays,
    },
  ].filter((value) => value !== false);
  // 超過している方を大きく出す。どちらも同じなら km を先にする。
  const [primary, secondary] = remaining.sort(
    (left, right) => Number(right.overdue) - Number(left.overdue),
  );
  const interval = [
    item.intervalKm != null && formatMaintenanceIntervalKm(item.intervalKm),
    item.intervalDays != null && formatMaintenanceIntervalDays(item.intervalDays),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={cellClass}>
      <p className={labelClass}>{item.categoryName}</p>
      {item.hasLastLog && primary ? (
        <RemainingValue label={primary.label} overdue={primary.overdue} />
      ) : (
        <p className={`${valueClass} text-slate-900 dark:text-slate-100`}>—</p>
      )}
      <div className="mt-1 space-y-0.5 text-xs text-slate-500">
        {!item.hasLastLog ? (
          <p>前回の記録がないため、残りは算出できません。</p>
        ) : (
          <>
            {secondary && (
              <p
                className={`font-bold ${
                  secondary.overdue
                    ? overdueClass
                    : "text-violet-700 dark:text-violet-300"
                }`}
              >
                {secondary.label}
              </p>
            )}
            <p>
              前回:{" "}
              {item.lastLogDate ? formatDateJa(new Date(item.lastLogDate)) : "—"}
              {item.lastLogOdometer != null &&
                ` · ${formatOdometer(item.lastLogOdometer)}`}
            </p>
          </>
        )}
        <p>{interval}</p>
      </div>
    </li>
  );
}

export function MaintenanceSchedulePanel({
  schedule,
  currentOdometerKm,
}: MaintenanceSchedulePanelProps) {
  if (schedule.length === 0) {
    return (
      <section className="app-card-muted border border-dashed border-slate-300 p-6 dark:border-slate-600">
        <h2 className="app-section-title">次回メンテナンスまで</h2>
        <p className="mt-2 text-sm text-slate-500">
          設定画面でカテゴリごとの交換・整備間隔（km / 日）を登録すると、残り距離・残り日数を表示します。
        </p>
      </section>
    );
  }

  return (
    <section className="app-card overflow-hidden p-0">
      <h2 className="sr-only">次回メンテナンスまで</h2>
      <ul className="flex flex-wrap gap-px bg-border">
        {currentOdometerKm != null && (
          <li className={cellClass}>
            <p className={labelClass}>総走行距離</p>
            <p className={`${valueClass} text-slate-900 dark:text-slate-100`}>
              {currentOdometerKm.toLocaleString("ja-JP")}
              <span className={`ml-1 ${unitClass}`}>km</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              給油・整備・走行距離の記録から
            </p>
          </li>
        )}
        {schedule.map((item) => (
          <ScheduleCell key={item.categoryId} item={item} />
        ))}
      </ul>
    </section>
  );
}
