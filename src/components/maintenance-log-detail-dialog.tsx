"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import {
  deleteMaintenanceLogAction,
  updateMaintenanceLogAction,
  type MaintenanceActionState,
} from "@/app/(app)/maintenance/actions";
import { DeleteConfirmPanel } from "@/components/delete-confirm-panel";
import { MaintenanceFormFields } from "@/components/maintenance-form-fields";
import { formatCurrency } from "@/lib/fuel-display";
import type { MaintenanceCategoryRecord } from "@/lib/maintenance-category-types";
import type { MaintenanceLogClientRecord } from "@/lib/maintenance-types";
import type { TireRecord } from "@/lib/tire-stats";
import { formatDateJa, formatOdometer } from "@/lib/vehicle-display";

const initialState: MaintenanceActionState = { ok: false };

type MaintenanceLogDetailDialogProps = {
  maintenanceLog: MaintenanceLogClientRecord;
  categories: MaintenanceCategoryRecord[];
  tires: TireRecord[];
  /** この記録での付け替え（例: "夏 → 冬"）。付け替えていなければ undefined。 */
  tireChangeLabel?: string;
  onClose: () => void;
};

function MaintenanceEditForm({
  maintenanceLog,
  categories,
  tires,
  onCancel,
}: {
  maintenanceLog: MaintenanceLogClientRecord;
  categories: MaintenanceCategoryRecord[];
  tires: TireRecord[];
  onCancel: () => void;
}) {
  const router = useRouter();
  const boundAction = updateMaintenanceLogAction.bind(null, maintenanceLog.id);
  const [state, formAction, pending] = useActionState(boundAction, initialState);

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onCancel();
    }
  }, [state.ok, onCancel, router]);

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <MaintenanceFormFields
        maintenanceLog={maintenanceLog}
        categories={categories}
        tires={tires}
        idPrefix={`edit-${maintenanceLog.id}`}
      />

      {state.error && <p className="app-alert-error">{state.error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="app-btn-primary">
          {pending ? "保存中..." : "変更を保存"}
        </button>
        <button type="button" onClick={onCancel} className="app-btn-secondary">
          キャンセル
        </button>
      </div>
    </form>
  );
}

/** メンテナンス履歴の行をタップして開く詳細。編集・削除もここで行う。 */
export function MaintenanceLogDetailDialog({
  maintenanceLog,
  categories,
  tires,
  tireChangeLabel,
  onClose,
}: MaintenanceLogDetailDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const titleId = `maintenance-log-${maintenanceLog.id}-title`;

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  // close() を通すと、開く前の行へフォーカスが戻る。
  function close() {
    dialogRef.current?.close();
  }

  function handleDeleteClick() {
    setDeleteError(null);
    setConfirmingDelete(true);
  }

  function handleDeleteCancel() {
    if (deleting) {
      return;
    }
    setConfirmingDelete(false);
    setDeleteError(null);
  }

  async function handleDeleteConfirm() {
    setDeleting(true);
    setDeleteError(null);

    const result = await deleteMaintenanceLogAction(maintenanceLog.id);

    if (!result.ok) {
      setDeleteError(result.error ?? "削除に失敗しました");
      setDeleting(false);
      return;
    }

    // 一覧から記録が消えると、このダイアログも外れる。
    router.refresh();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      // 編集中は Esc や背景タップで入力が消えないようにする。
      onCancel={(event) => {
        if (editing || deleting) {
          event.preventDefault();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !editing && !deleting) {
          close();
        }
      }}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-surface p-0 text-foreground backdrop:bg-slate-900/50 sm:my-auto sm:max-w-md sm:rounded-2xl"
    >
      {/* 余白を内側に持たせ、dialog 自身へのクリックを背景タップだけにする。 */}
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-between gap-3">
          <h3 id={titleId} className="app-section-title">
            {formatDateJa(maintenanceLog.date)}
            {editing && "の記録を編集"}
          </h3>
          {!editing && (
            <button
              type="button"
              onClick={close}
              disabled={deleting}
              className="app-btn-secondary"
            >
              閉じる
            </button>
          )}
        </div>

        {editing ? (
          <MaintenanceEditForm
            maintenanceLog={maintenanceLog}
            categories={categories}
            tires={tires}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {[
                ["カテゴリ", maintenanceLog.categoryName],
                ["総走行距離", formatOdometer(maintenanceLog.odometer)],
                ["費用", formatCurrency(maintenanceLog.cost)],
                ...(tireChangeLabel ? [["タイヤ", tireChangeLabel]] : []),
              ].map(([label, value]) => (
                <div key={label} className="app-detail-cell">
                  <dt className="app-text-subtle text-xs">{label}</dt>
                  <dd className="text-sm font-medium break-words">{value}</dd>
                </div>
              ))}
            </dl>
            {maintenanceLog.notes && (
              <p className="app-text-muted mt-2 whitespace-pre-wrap text-sm">
                {maintenanceLog.notes}
              </p>
            )}

            {confirmingDelete ? (
              <div className="mt-4">
                <DeleteConfirmPanel
                  title="このメンテナンス記録を削除しますか？"
                  description={`${formatDateJa(maintenanceLog.date)}の記録（${formatCurrency(maintenanceLog.cost)}）を削除します。この操作は取り消せません。`}
                  deleting={deleting}
                  error={deleteError}
                  onCancel={handleDeleteCancel}
                  onConfirm={handleDeleteConfirm}
                />
              </div>
            ) : (
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="app-btn-secondary flex-1"
                >
                  編集
                </button>
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  className="app-btn-danger flex-1"
                >
                  削除
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
