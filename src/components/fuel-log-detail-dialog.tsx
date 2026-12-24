"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import {
  deleteFuelLogAction,
  sendFuelLogToKakeiboAction,
  updateFuelLogAction,
  type FuelActionState,
} from "@/app/(app)/fuel/actions";
import { DeleteConfirmPanel } from "@/components/delete-confirm-panel";
import { FuelFormFields } from "@/components/fuel-form-fields";
import {
  formatCurrency,
  formatDistanceKmValue,
  formatFuelAmount,
  formatFuelEfficiency,
  formatPricePerLiter,
} from "@/lib/fuel-display";
import type { GasStationBrandRecord } from "@/lib/gas-station-brand-types";
import type { KnownGasStation } from "@/lib/gas-stations";
import {
  getPreviousOdometer,
  type FuelLogClientRecord,
} from "@/lib/fuel-types";
import { formatDateJa } from "@/lib/vehicle-display";

const initialState: FuelActionState = { ok: false };

// zaim_money_id は OAuth 時代（#26）に Zaim へ直接登録した記録の印。送信済みの判定に残す。
export function isSentToKakeibo(fuelLog: FuelLogClientRecord): boolean {
  return Boolean(fuelLog.assetManagerReceiptId ?? fuelLog.zaimMoneyId);
}

type FuelLogDetailDialogProps = {
  fuelLog: FuelLogClientRecord;
  fuelLogs: FuelLogClientRecord[];
  vehicleInitialOdometer?: number | null;
  cumulativeDistanceKm: number;
  efficiency: number | null;
  knownGasStations: KnownGasStation[];
  pickerGasStations: KnownGasStation[];
  gasStationBrands: GasStationBrandRecord[];
  kakeiboEnabled: boolean;
  onClose: () => void;
};

function FuelEditForm({
  fuelLog,
  fuelLogs,
  vehicleInitialOdometer,
  onCancel,
  knownGasStations,
  pickerGasStations,
  gasStationBrands,
}: {
  fuelLog: FuelLogClientRecord;
  fuelLogs: FuelLogClientRecord[];
  vehicleInitialOdometer?: number | null;
  onCancel: () => void;
  knownGasStations: KnownGasStation[];
  pickerGasStations: KnownGasStation[];
  gasStationBrands: GasStationBrandRecord[];
}) {
  const router = useRouter();
  const boundAction = updateFuelLogAction.bind(null, fuelLog.id);
  const [state, formAction, pending] = useActionState(
    boundAction,
    initialState,
  );

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onCancel();
    }
  }, [state.ok, onCancel, router]);

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <FuelFormFields
        fuelLog={fuelLog}
        fuelLogs={fuelLogs}
        idPrefix={`edit-${fuelLog.id}`}
        previousOdometer={getPreviousOdometer(
          fuelLogs,
          vehicleInitialOdometer,
          fuelLog.id,
        )}
        knownGasStations={knownGasStations}
        pickerGasStations={pickerGasStations}
        gasStationBrands={gasStationBrands}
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

function DetailCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="app-detail-cell">
      <dt className="app-text-subtle text-xs">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

/** 給油履歴の行をタップして開く詳細。編集・削除・家計簿への送信もここで行う。 */
export function FuelLogDetailDialog({
  fuelLog,
  fuelLogs,
  vehicleInitialOdometer,
  cumulativeDistanceKm,
  efficiency,
  knownGasStations,
  pickerGasStations,
  gasStationBrands,
  kakeiboEnabled,
  onClose,
}: FuelLogDetailDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [kakeiboSending, setKakeiboSending] = useState(false);
  const [kakeiboError, setKakeiboError] = useState<string | null>(null);
  const sentToKakeibo = isSentToKakeibo(fuelLog);
  const stationName = fuelLog.gasStationName || fuelLog.gasStationBrands;
  const titleId = `fuel-log-${fuelLog.id}-title`;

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

  async function handleKakeiboSend() {
    setKakeiboSending(true);
    setKakeiboError(null);

    const result = await sendFuelLogToKakeiboAction(fuelLog.id);

    if (!result.ok) {
      setKakeiboError(result.error ?? "家計簿へ送信できませんでした");
      setKakeiboSending(false);
      return;
    }

    setKakeiboSending(false);
    router.refresh();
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

    const result = await deleteFuelLogAction(fuelLog.id);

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
            {formatDateJa(fuelLog.date)}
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
          <FuelEditForm
            fuelLog={fuelLog}
            fuelLogs={fuelLogs}
            vehicleInitialOdometer={vehicleInitialOdometer}
            knownGasStations={knownGasStations}
            pickerGasStations={pickerGasStations}
            gasStationBrands={gasStationBrands}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            {stationName && (
              <p className="app-text-muted mt-3 text-sm">{stationName}</p>
            )}

            <dl className="mt-4 grid grid-cols-2 gap-2">
              <DetailCell label="合計金額" value={formatCurrency(fuelLog.totalCost)} />
              <DetailCell label="給油量" value={formatFuelAmount(fuelLog.fuelAmount)} />
              <DetailCell label="単価" value={formatPricePerLiter(fuelLog.pricePerLiter)} />
              {efficiency !== null && (
                <DetailCell label="燃費" value={formatFuelEfficiency(efficiency)} />
              )}
              <DetailCell
                label="前回からの距離"
                value={formatDistanceKmValue(fuelLog.distanceKm)}
              />
              <DetailCell
                label="累計距離"
                value={formatDistanceKmValue(cumulativeDistanceKm)}
              />
              <DetailCell
                label="満タン"
                value={fuelLog.isFull ? "はい" : "いいえ"}
              />
              {kakeiboEnabled && (
                <DetailCell
                  label="家計簿"
                  value={sentToKakeibo ? "送信済み" : "未送信"}
                />
              )}
            </dl>

            {confirmingDelete ? (
              <div className="mt-4">
                <DeleteConfirmPanel
                  title="この給油記録を削除しますか？"
                  description={`${formatDateJa(fuelLog.date)}の記録（${formatCurrency(fuelLog.totalCost)}）を削除します。この操作は取り消せません。`}
                  deleting={deleting}
                  error={deleteError}
                  onCancel={handleDeleteCancel}
                  onConfirm={handleDeleteConfirm}
                />
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {kakeiboEnabled && !sentToKakeibo && (
                  <button
                    type="button"
                    onClick={handleKakeiboSend}
                    disabled={kakeiboSending}
                    className="app-btn-secondary w-full border-lime-200 text-lime-800 hover:border-lime-300 hover:bg-lime-50 dark:border-lime-800 dark:text-lime-200 dark:hover:border-lime-700 dark:hover:bg-lime-950/50"
                  >
                    {kakeiboSending ? "送信中..." : "家計簿へ送る"}
                  </button>
                )}
                {kakeiboError && (
                  <p className="app-alert-error">{kakeiboError}</p>
                )}
                <div className="flex gap-2">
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
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
