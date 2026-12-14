"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { deleteMaintenanceLogsAction } from "@/app/(app)/maintenance/actions";
import { AppIconBadge } from "@/components/app-icon";
import { DeleteConfirmPanel } from "@/components/delete-confirm-panel";
import { MaintenanceLogDetailDialog } from "@/components/maintenance-log-detail-dialog";
import { formatCurrency } from "@/lib/fuel-display";
import type { MaintenanceCategoryRecord } from "@/lib/maintenance-category-types";
import {
  buildMaintenanceCategoryColorIndexById,
  getMaintenanceCategoryColorStyleById,
} from "@/lib/maintenance-category-colors";
import type { MaintenanceLogClientRecord } from "@/lib/maintenance-types";
import { buildTireChangeByLogId, type TireRecord } from "@/lib/tire-stats";
import { formatDateJa, formatDateSlashJa, formatOdometer } from "@/lib/vehicle-display";

type MaintenanceListProps = {
  maintenanceLogs: MaintenanceLogClientRecord[];
  categories: MaintenanceCategoryRecord[];
  tires: TireRecord[];
};

const headCellClass =
  "border-b border-border bg-surface-muted px-3 py-2.5 text-xs font-semibold text-muted";
const cellClass = "h-13 border-b border-border px-3 py-2 group-last:border-b-0";
const stickyDateClass = "sticky z-10 shadow-[1px_0_0_var(--border)]";

function MaintenanceLogRow({
  maintenanceLog,
  categoryColorIndexById,
  selectionMode,
  selected,
  showTireColumn,
  tireChangeLabel,
  onActivate,
}: {
  maintenanceLog: MaintenanceLogClientRecord;
  categoryColorIndexById: Map<string, number>;
  selectionMode: boolean;
  selected: boolean;
  showTireColumn: boolean;
  tireChangeLabel: string | undefined;
  /** 通常は詳細を開き、まとめて削除中は選択を切り替える。 */
  onActivate: () => void;
}) {
  const date = formatDateSlashJa(maintenanceLog.date);
  const categoryColorStyle = getMaintenanceCategoryColorStyleById(
    maintenanceLog.categoryId,
    categoryColorIndexById,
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
            aria-label={`${formatDateJa(maintenanceLog.date)}の記録を選択`}
          />
        </td>
      )}
      <td
        className={`${cellClass} ${stickyDateClass} ${selectionMode ? "left-11" : "left-0"}`}
      >
        {selectionMode ? (
          date
        ) : (
          // 行のクリックはキーボードで操作できないため、日付をボタンにする。
          <button
            type="button"
            aria-haspopup="dialog"
            className="block cursor-pointer text-left font-medium"
          >
            {date}
          </button>
        )}
      </td>
      <td className={cellClass}>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{
            backgroundColor: categoryColorStyle.badgeBackground,
            color: categoryColorStyle.badgeText,
          }}
        >
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: categoryColorStyle.color }}
            aria-hidden
          />
          {maintenanceLog.categoryName}
        </span>
      </td>
      {showTireColumn && (
        <td className={cellClass}>{tireChangeLabel ?? "—"}</td>
      )}
      <td className={`${cellClass} text-right font-semibold`}>
        {formatCurrency(maintenanceLog.cost)}
      </td>
      <td className={`${cellClass} text-right`}>
        {formatOdometer(maintenanceLog.odometer)}
      </td>
      <td className={`${cellClass} max-w-48 truncate`}>
        {maintenanceLog.notes?.replace(/\s+/g, " ") || "—"}
      </td>
    </tr>
  );
}

export function MaintenanceList({
  maintenanceLogs,
  categories,
  tires,
}: MaintenanceListProps) {
  const router = useRouter();
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);

  const categoryColorIndexById = useMemo(
    () => buildMaintenanceCategoryColorIndexById(categories),
    [categories],
  );

  // 絞り込み中でも「どのタイヤから」が変わらないよう、全記録から作る。
  const tireChangeLabelById = useMemo(() => {
    const nameById = new Map(tires.map((tire) => [tire.id, tire.name]));
    const labels = new Map<string, string>();

    for (const [logId, change] of buildTireChangeByLogId(maintenanceLogs)) {
      const to = nameById.get(change.toTireId);
      const from =
        change.fromTireId && change.fromTireId !== change.toTireId
          ? nameById.get(change.fromTireId)
          : undefined;

      if (to) {
        labels.set(logId, from ? `${from} → ${to}` : to);
      }
    }

    return labels;
  }, [maintenanceLogs, tires]);

  const filterCategories = useMemo(() => {
    const categoryIdsInLogs = new Set(
      maintenanceLogs.map((log) => log.categoryId),
    );

    return categories
      .filter((category) => categoryIdsInLogs.has(category.id))
      .sort((left, right) => left.displayOrder - right.displayOrder);
  }, [categories, maintenanceLogs]);

  const filteredLogs = useMemo(() => {
    if (!selectedCategoryId) {
      return maintenanceLogs;
    }

    return maintenanceLogs.filter(
      (log) => log.categoryId === selectedCategoryId,
    );
  }, [maintenanceLogs, selectedCategoryId]);

  // 削除などで一覧から消えた記録は、詳細も閉じた扱いになる。
  const openedLog = maintenanceLogs.find((log) => log.id === openedId);

  const selectedCount = selectedIds.size;
  const allSelected =
    filteredLogs.length > 0 && selectedCount === filteredLogs.length;

  function handleCategoryFilterClick(categoryId: string) {
    setSelectedCategoryId((current) =>
      current === categoryId ? null : categoryId,
    );
    setSelectedIds(new Set());
    setConfirmingBulkDelete(false);
    setBulkDeleteError(null);
  }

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

  function toggleSelect(maintenanceLogId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);

      if (next.has(maintenanceLogId)) {
        next.delete(maintenanceLogId);
      } else {
        next.add(maintenanceLogId);
      }

      return next;
    });
  }

  function selectAll() {
    setSelectedIds(new Set(filteredLogs.map((log) => log.id)));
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

    const result = await deleteMaintenanceLogsAction([...selectedIds]);

    if (!result.ok) {
      setBulkDeleteError(result.error ?? "削除に失敗しました");
      setBulkDeleting(false);
      return;
    }

    exitSelectionMode();
    setBulkDeleting(false);
    router.refresh();
  }

  if (maintenanceLogs.length === 0) {
    return (
      <section className="app-card-muted border border-dashed border-slate-300 p-8 text-center dark:border-slate-600">
        <AppIconBadge name="wrench" tone="slate" className="mx-auto" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
          メンテナンス記録はまだありません
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          <Link
            href="/maintenance/new"
            className="font-medium text-violet-700 hover:underline dark:text-violet-300"
          >
            メンテナンスを記録する
          </Link>
          から最初の整備を登録してください
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="app-section-title">
          整備履歴（
          {selectedCategoryId
            ? `${filteredLogs.length}件 / 全${maintenanceLogs.length}件`
            : `${maintenanceLogs.length}件`}
          ）
        </h2>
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

      {filterCategories.length > 1 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            {selectedCategoryId
              ? "同じカテゴリをもう一度タップするとすべて表示に戻ります"
              : "カテゴリをタップすると、その整備記録だけを表示します"}
          </p>
          <ul className="flex flex-wrap gap-2">
            {filterCategories.map((category) => {
              const isSelected = selectedCategoryId === category.id;
              const isDimmed =
                selectedCategoryId != null && selectedCategoryId !== category.id;
              const colorStyle = getMaintenanceCategoryColorStyleById(
                category.id,
                categoryColorIndexById,
              );

              return (
                <li key={category.id}>
                  <button
                    type="button"
                    onClick={() => handleCategoryFilterClick(category.id)}
                    aria-pressed={isSelected}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition"
                    style={
                      isSelected
                        ? {
                            backgroundColor: colorStyle.filterSelectedBackground,
                            color: colorStyle.filterSelectedText,
                            boxShadow: `0 0 0 2px ${colorStyle.color}`,
                          }
                        : isDimmed
                          ? {
                              backgroundColor: colorStyle.filterDimmedBackground,
                              color: colorStyle.filterDimmedText,
                            }
                          : {
                              backgroundColor: colorStyle.filterIdleBackground,
                              color: colorStyle.filterIdleText,
                            }
                    }
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: colorStyle.color }}
                      aria-hidden
                    />
                    {category.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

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
              title={`選択した${selectedCount}件のメンテナンス記録を削除しますか？`}
              description="選択した記録をすべて削除します。この操作は取り消せません。"
              deleting={bulkDeleting}
              error={bulkDeleteError}
              onCancel={handleBulkDeleteCancel}
              onConfirm={handleBulkDeleteConfirm}
            />
          )}
        </div>
      )}

      {filteredLogs.length === 0 ? (
        <p className="app-card-muted border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-600">
          このカテゴリの整備記録はありません
        </p>
      ) : (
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
                  <th className={`${headCellClass} text-left`}>カテゴリ</th>
                  {tireChangeLabelById.size > 0 && (
                    <th className={`${headCellClass} text-left`}>タイヤ</th>
                  )}
                  <th className={`${headCellClass} text-right`}>金額</th>
                  <th className={`${headCellClass} text-right`}>走行距離</th>
                  <th className={`${headCellClass} text-left`}>メモ</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((maintenanceLog) => (
                  <MaintenanceLogRow
                    key={maintenanceLog.id}
                    maintenanceLog={maintenanceLog}
                    categoryColorIndexById={categoryColorIndexById}
                    selectionMode={selectionMode}
                    selected={selectionMode && selectedIds.has(maintenanceLog.id)}
                    showTireColumn={tireChangeLabelById.size > 0}
                    tireChangeLabel={tireChangeLabelById.get(maintenanceLog.id)}
                    onActivate={() => {
                      if (!selectionMode) {
                        setOpenedId(maintenanceLog.id);
                      } else if (!bulkDeleting) {
                        toggleSelect(maintenanceLog.id);
                      }
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {openedLog && (
        <MaintenanceLogDetailDialog
          key={openedLog.id}
          maintenanceLog={openedLog}
          categories={categories}
          tires={tires}
          tireChangeLabel={tireChangeLabelById.get(openedLog.id)}
          onClose={() => setOpenedId(null)}
        />
      )}
    </section>
  );
}
