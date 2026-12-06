"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteFuelLogsAction } from "@/app/(app)/fuel/actions";
import { AppIconBadge } from "@/components/app-icon";
import { DeleteConfirmPanel } from "@/components/delete-confirm-panel";
import {
  FuelLogDetailDialog,
  isSentToKakeibo,
} from "@/components/fuel-log-detail-dialog";
import {
  formatCurrency,
  formatFuelAmount,
  formatFuelEfficiency,
  formatPricePerLiter,
} from "@/lib/fuel-display";
import { computeFuelEfficiencyByLogId } from "@/lib/fuel-stats";
import type { GasStationBrandRecord } from "@/lib/gas-station-brand-types";
import type { KnownGasStation } from "@/lib/gas-stations";
import {
  buildCumulativeDistanceByLogId,
  type FuelLogClientRecord,
} from "@/lib/fuel-types";
import { formatDateJa, formatDateSlashJa } from "@/lib/vehicle-display";

type FuelListProps = {
  fuelLogs: FuelLogClientRecord[];
  vehicleInitialOdometer?: number | null;
  knownGasStations: KnownGasStation[];
  pickerGasStations: KnownGasStation[];
  gasStationBrands: GasStationBrandRecord[];
  /** 家計簿連携が使えるときだけ、未送信の印と「家計簿へ送る」を出す。 */
  kakeiboEnabled?: boolean;
};

const headCellClass =
  "border-b border-border bg-surface-muted px-3 py-2.5 text-xs font-semibold text-muted";
const cellClass = "h-13 border-b border-border px-3 py-2 group-last:border-b-0";
const stickyDateClass = "sticky z-10 shadow-[1px_0_0_var(--border)]";

function FuelLogRow({
  fuelLog,
  efficiency,
  selectionMode,
  selected,
  onActivate,
  kakeiboEnabled,
}: {
  fuelLog: FuelLogClientRecord;
  efficiency: number | null;
  selectionMode: boolean;
  selected: boolean;
  /** 通常は詳細を開き、まとめて削除中は選択を切り替える。 */
  onActivate: () => void;
  kakeiboEnabled: boolean;
}) {
  const date = formatDateSlashJa(fuelLog.date);
  const unsent = kakeiboEnabled && !isSentToKakeibo(fuelLog);
  const unsentBadge = unsent && (
    <span className="block w-max rounded-full bg-lime-100 px-2 text-[11px] leading-4 font-semibold text-lime-800 dark:bg-lime-900/40 dark:text-lime-200">
      未送信
    </span>
  );

  return (
    <tr
      onClick={onActivate}
      className={`group cursor-pointer ${
        selected
          ? "[&>td]:bg-surface-muted"
          : "[&>td]:bg-surface hover:[&>td]:bg-surface-muted"
      }`}
    >
      {selectionMode && (
        <td className={`${cellClass} sticky left-0 z-10 w-11 min-w-11`}>
          <input
            type="checkbox"
            checked={selected}
            onChange={onActivate}
            onClick={(event) => event.stopPropagation()}
            className="block h-4 w-4 rounded border-slate-300 accent-accent dark:border-slate-600 dark:bg-slate-700"
            aria-label={`${formatDateJa(fuelLog.date)}の記録を選択`}
          />
        </td>
      )}
      <td
        className={`${cellClass} ${stickyDateClass} ${selectionMode ? "left-11" : "left-0"}`}
      >
        {selectionMode ? (
          <>
            {date}
            {unsentBadge}
          </>
        ) : (
          // 行のクリックはキーボードで操作できないため、日付をボタンにする。
          <button
            type="button"
            aria-haspopup="dialog"
            className="block cursor-pointer text-left font-medium"
          >
            {date}
            {unsentBadge}
          </button>
        )}
      </td>
      <td className={`${cellClass} text-right font-semibold`}>
        {formatCurrency(fuelLog.totalCost)}
      </td>
      <td className={`${cellClass} text-right`}>
        {formatFuelAmount(fuelLog.fuelAmount)}
      </td>
      <td className={`${cellClass} text-right`}>
        {formatPricePerLiter(fuelLog.pricePerLiter)}
      </td>
      <td className={`${cellClass} text-right`}>
        {efficiency !== null ? formatFuelEfficiency(efficiency) : "—"}
      </td>
      <td className={cellClass}>
        {fuelLog.gasStationName || fuelLog.gasStationBrands || "—"}
      </td>
    </tr>
  );
}

export function FuelList({
  fuelLogs,
  vehicleInitialOdometer = null,
  knownGasStations,
  pickerGasStations,
  gasStationBrands,
  kakeiboEnabled = false,
}: FuelListProps) {
  const router = useRouter();
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);

  const selectedCount = selectedIds.size;
  const allSelected =
    fuelLogs.length > 0 && selectedCount === fuelLogs.length;
  const cumulativeDistanceByLogId = buildCumulativeDistanceByLogId(fuelLogs);
  const efficiencyByLogId = computeFuelEfficiencyByLogId(fuelLogs);
  // 削除などで一覧から消えた記録は、詳細も閉じた扱いになる。
  const openedLog = fuelLogs.find((fuelLog) => fuelLog.id === openedId);

  function enterSelectionMode() {
    setSelectionMode(true);
    setSelectedIds(new Set());
    setBulkDeleteError(null);
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setConfirmingBulkDelete(false);
    setBulkDeleteError(null);
  }

  function toggleSelect(fuelLogId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);

      if (next.has(fuelLogId)) {
        next.delete(fuelLogId);
      } else {
        next.add(fuelLogId);
      }

      return next;
    });
  }

  function selectAll() {
    setSelectedIds(new Set(fuelLogs.map((fuelLog) => fuelLog.id)));
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function handleBulkDeleteClick() {
    if (selectedCount === 0) {
      return;
    }

    setBulkDeleteError(null);
    setConfirmingBulkDelete(true);
  }

  function handleBulkDeleteCancel() {
    if (bulkDeleting) {
      return;
    }
    setConfirmingBulkDelete(false);
    setBulkDeleteError(null);
  }

  async function handleBulkDeleteConfirm() {
    setBulkDeleting(true);
    setBulkDeleteError(null);

    const result = await deleteFuelLogsAction([...selectedIds]);

    if (!result.ok) {
      setBulkDeleteError(result.error ?? "削除に失敗しました");
      setBulkDeleting(false);
      return;
    }

    exitSelectionMode();
    setBulkDeleting(false);
    router.refresh();
  }

  if (fuelLogs.length === 0) {
    return (
      <section className="app-card-muted border border-dashed border-slate-300 p-8 text-center dark:border-slate-600">
        <AppIconBadge name="fuel" tone="slate" className="mx-auto" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
          給油記録はまだありません
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          <Link href="/fuel/new" className="font-medium text-amber-700 hover:underline dark:text-amber-300">
            給油を記録する
          </Link>
          から最初の給油を登録してください
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="app-section-title">給油履歴（{fuelLogs.length}件）</h2>
        {!selectionMode ? (
          <button
            type="button"
            onClick={enterSelectionMode}
            className="app-btn-secondary text-sm"
          >
            まとめて削除
          </button>
        ) : (
          <button
            type="button"
            onClick={exitSelectionMode}
            disabled={bulkDeleting}
            className="app-btn-secondary text-sm"
          >
            キャンセル
          </button>
        )}
      </div>

      {selectionMode && (
        <div className="app-card space-y-3 p-3">
          {!confirmingBulkDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={allSelected ? clearSelection : selectAll}
                disabled={bulkDeleting}
                className="app-btn-secondary text-sm"
              >
                {allSelected ? "選択解除" : "すべて選択"}
              </button>
              <button
                type="button"
                onClick={handleBulkDeleteClick}
                disabled={bulkDeleting || selectedCount === 0}
                className="app-btn-danger text-sm"
              >
                {selectedCount > 0 ? `${selectedCount}件を削除` : "削除"}
              </button>
              <p className="ml-auto text-sm text-slate-500">
                {selectedCount > 0
                  ? `${selectedCount}件選択中`
                  : "削除する記録を選択してください"}
              </p>
            </div>
          ) : (
            <DeleteConfirmPanel
              title={`選択した${selectedCount}件の給油記録を削除しますか？`}
              description="選択した記録をすべて削除します。この操作は取り消せません。"
              deleting={bulkDeleting}
              error={bulkDeleteError}
              onCancel={handleBulkDeleteCancel}
              onConfirm={handleBulkDeleteConfirm}
            />
          )}
        </div>
      )}

      {/* ページ全体は横に動かさず、列が収まらないときはこの中だけ横スクロールする。 */}
      <div className="app-card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm whitespace-nowrap tabular-nums">
            <thead>
              <tr>
                {selectionMode && (
                  <th className={`${headCellClass} sticky left-0 z-10`}>
                    <span className="sr-only">選択</span>
                  </th>
                )}
                <th
                  className={`${headCellClass} ${stickyDateClass} text-left ${selectionMode ? "left-11" : "left-0"}`}
                >
                  日付
                </th>
                <th className={`${headCellClass} text-right`}>金額</th>
                <th className={`${headCellClass} text-right`}>給油量</th>
                <th className={`${headCellClass} text-right`}>単価</th>
                <th className={`${headCellClass} text-right`}>燃費</th>
                <th className={`${headCellClass} text-left`}>店舗名</th>
              </tr>
            </thead>
            <tbody>
              {fuelLogs.map((fuelLog) => (
                <FuelLogRow
                  key={fuelLog.id}
                  fuelLog={fuelLog}
                  efficiency={efficiencyByLogId.get(fuelLog.id) ?? null}
                  selectionMode={selectionMode}
                  selected={selectionMode && selectedIds.has(fuelLog.id)}
                  onActivate={() => {
                    if (!selectionMode) {
                      setOpenedId(fuelLog.id);
                    } else if (!bulkDeleting) {
                      toggleSelect(fuelLog.id);
                    }
                  }}
                  kakeiboEnabled={kakeiboEnabled}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {openedLog && (
        <FuelLogDetailDialog
          key={openedLog.id}
          fuelLog={openedLog}
          fuelLogs={fuelLogs}
          vehicleInitialOdometer={vehicleInitialOdometer}
          cumulativeDistanceKm={
            cumulativeDistanceByLogId.get(openedLog.id) ?? openedLog.distanceKm
          }
          efficiency={efficiencyByLogId.get(openedLog.id) ?? null}
          knownGasStations={knownGasStations}
          pickerGasStations={pickerGasStations}
          gasStationBrands={gasStationBrands}
          kakeiboEnabled={kakeiboEnabled}
          onClose={() => setOpenedId(null)}
        />
      )}
    </section>
  );
}
