"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import {
  deleteTireAction,
  saveTireAction,
  type MaintenanceActionState,
} from "@/app/(app)/maintenance/actions";
import { DeleteConfirmPanel } from "@/components/delete-confirm-panel";
import { MAX_TIRE_KM, MAX_TIRE_NAME_LENGTH } from "@/lib/maintenance-constants";
import type { TireUsage } from "@/lib/tire-stats";

const initialState: MaintenanceActionState = { ok: false };

const km = (value: number) => `${value.toLocaleString("ja-JP")} km`;

/** tire が null なら追加。 */
function TireDialog({
  vehicleId,
  tire,
  onClose,
}: {
  vehicleId: string;
  tire: TireUsage | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const boundAction = saveTireAction.bind(null, vehicleId, tire?.id ?? null);
  const [state, formAction, pending] = useActionState(boundAction, initialState);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  // close() を通すと、開く前のボタンへフォーカスが戻る。
  function close() {
    dialogRef.current?.close();
  }

  useEffect(() => {
    if (state.ok) {
      dialogRef.current?.close();
    }
  }, [state.ok]);

  async function handleDelete(tireId: string) {
    setDeleting(true);
    setDeleteError(null);

    const result = await deleteTireAction(tireId);

    if (!result.ok) {
      setDeleteError(result.error ?? "削除に失敗しました");
      setDeleting(false);
      return;
    }

    close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tire-dialog-title"
      onClose={onClose}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-surface p-0 text-foreground backdrop:bg-slate-900/50 sm:my-auto sm:max-w-md sm:rounded-2xl"
    >
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center justify-between gap-3">
          <h3 id="tire-dialog-title" className="app-section-title">
            {tire ? "タイヤを編集" : "タイヤを追加"}
          </h3>
          <button
            type="button"
            onClick={close}
            aria-label="閉じる"
            className="app-btn-secondary"
          >
            ✕
          </button>
        </div>

        <form action={formAction} className="mt-4 space-y-4">
          <div>
            <label htmlFor="tire-name" className="app-label">
              名前
            </label>
            <input
              id="tire-name"
              name="name"
              required
              maxLength={MAX_TIRE_NAME_LENGTH}
              placeholder="例: スタッドレスタイヤ"
              defaultValue={tire?.name ?? ""}
              className="app-input"
            />
          </div>
          <div>
            <label htmlFor="tire-life" className="app-label">
              交換の目安（km・任意）
            </label>
            <input
              id="tire-life"
              name="lifeKm"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_TIRE_KM}
              step={1}
              placeholder="例: 30000"
              defaultValue={tire?.lifeKm ?? ""}
              className="app-input"
            />
          </div>
          <div>
            <label htmlFor="tire-initial" className="app-label">
              登録前に走った距離（km）
            </label>
            <input
              id="tire-initial"
              name="initialKm"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_TIRE_KM}
              step={1}
              defaultValue={tire?.initialKm ?? 0}
              className="app-input"
            />
            <p className="mt-1 text-xs text-slate-500">新品なら 0 のままにします</p>
          </div>
          {tire && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="isRetired"
                defaultChecked={tire.isRetired}
                className="mt-0.5 h-4 w-4 accent-accent"
              />
              <span>
                使用終了にする
                <span className="block text-xs text-slate-500">
                  新しい記録の選択肢から外します。過去の記録は残ります
                </span>
              </span>
            </label>
          )}

          {state.error && <p className="app-alert-error">{state.error}</p>}

          <button
            type="submit"
            disabled={pending || deleting}
            className="app-btn-primary w-full"
          >
            {pending ? "保存中..." : tire ? "保存" : "追加する"}
          </button>
        </form>

        {tire &&
          (confirmingDelete ? (
            <div className="mt-4">
              <DeleteConfirmPanel
                title="このタイヤを削除しますか？"
                description={`「${tire.name}」を削除します。この操作は取り消せません。`}
                deleting={deleting}
                error={deleteError}
                onCancel={() => {
                  setConfirmingDelete(false);
                  setDeleteError(null);
                }}
                onConfirm={() => handleDelete(tire.id)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="app-btn-danger mt-3 w-full"
            >
              削除
            </button>
          ))}
      </div>
    </dialog>
  );
}

function TireCard({ tire, onEdit }: { tire: TireUsage; onEdit: () => void }) {
  const isOver = tire.remainingKm != null && tire.remainingKm < 0;

  return (
    // 半透明は中身だけにかける。マス自体にかけると下地の区切り線の色が透ける。
    <li className="min-w-0 flex-[1_1_100%] bg-surface p-4 sm:flex-[1_1_calc(50%-1px)]">
      <div className={tire.isRetired ? "opacity-60" : ""}>
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 font-medium break-words text-slate-900 dark:text-slate-100">
            {tire.name}
            {tire.isMounted && (
              <span className="ml-2 inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                装着中
              </span>
            )}
            {tire.isRetired && (
              <span className="ml-2 text-xs font-normal text-slate-500">使用終了</span>
            )}
          </p>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={`${tire.name}を編集`}
            onClick={onEdit}
            className="shrink-0 cursor-pointer text-sm font-medium text-violet-700 hover:underline dark:text-violet-300"
          >
            編集
          </button>
        </div>
        <p className="mt-1 text-2xl font-bold tabular-nums">
          {tire.totalKm.toLocaleString("ja-JP")}
          <span className="ml-1 text-sm font-normal text-slate-500">km 走行</span>
        </p>
        {tire.lifeKm != null && tire.remainingKm != null && (
          <>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
              aria-hidden
            >
              <div
                className={`h-full ${isOver ? "bg-red-500" : "bg-violet-500"}`}
                style={{ width: `${Math.min(100, (tire.totalKm / tire.lifeKm) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isOver
                    ? "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200"
                    : "bg-violet-100 text-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
                }`}
              >
                {isOver
                  ? `目安を ${km(-tire.remainingKm)} 超過`
                  : `目安まで あと ${km(tire.remainingKm)}`}
              </span>
              <span className="text-xs text-slate-500">目安 {km(tire.lifeKm)}</span>
            </div>
          </>
        )}
        {tire.initialKm > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            うち登録前の走行 {km(tire.initialKm)}
          </p>
        )}
      </div>
    </li>
  );
}

export function TireSection({
  vehicleId,
  tires,
}: {
  vehicleId: string;
  tires: TireUsage[];
}) {
  // undefined はダイアログを閉じている状態、null は追加。
  const [editingId, setEditingId] = useState<string | null | undefined>(undefined);
  const editingTire = tires.find((tire) => tire.id === editingId) ?? null;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="app-section-title">タイヤ</h2>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setEditingId(null)}
          className="app-btn-secondary text-sm"
        >
          タイヤを追加
        </button>
      </div>
      <p className="text-sm text-slate-500">
        {tires.length === 0
          ? "夏用・冬用などのタイヤを登録すると、タイヤごとの走行距離を確認できます。"
          : tires.some((tire) => tire.isMounted)
            ? "メンテナンス記録で「装着したタイヤ」を選ぶと、走行距離を自動で集計します。"
            : "いま装着しているタイヤを「装着したタイヤ」で選んだメンテナンス記録（費用0円でも可）を登録すると、そこから走行距離を数えます。"}
      </p>
      {tires.length > 0 && (
        <div className="app-card overflow-hidden p-0">
          <ul className="flex flex-wrap gap-px bg-border">
            {tires.map((tire) => (
              <TireCard
                key={tire.id}
                tire={tire}
                onEdit={() => setEditingId(tire.id)}
              />
            ))}
          </ul>
        </div>
      )}
      {editingId !== undefined && (
        <TireDialog
          key={editingId ?? "new"}
          vehicleId={vehicleId}
          tire={editingTire}
          onClose={() => setEditingId(undefined)}
        />
      )}
    </section>
  );
}
