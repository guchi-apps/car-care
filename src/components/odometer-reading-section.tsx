"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import {
  createOdometerReadingAction,
  deleteOdometerReadingAction,
  type OdometerActionState,
} from "@/app/(app)/vehicles/odometer-actions";
import { MAX_ODOMETER } from "@/lib/fuel-constants";
import type { OdometerReadingRecord } from "@/lib/odometer-readings";
import { formatDateForInput, formatDateSlashJa } from "@/lib/vehicle-display";

const initialState: OdometerActionState = { ok: false };

const km = (value: number) => `${value.toLocaleString("ja-JP")} km`;

type OdometerReadingSectionProps = {
  vehicleId: string;
  readings: OdometerReadingRecord[];
  currentOdometerKm: number | null;
};

/** 車両の詳細に置く「走行距離の記録」（#376）。日付を選んで記録・一覧・削除。 */
export function OdometerReadingSection({
  vehicleId,
  readings,
  currentOdometerKm,
}: OdometerReadingSectionProps) {
  const boundAction = createOdometerReadingAction.bind(null, vehicleId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const [today] = useState(() => formatDateForInput(new Date()));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok, state.resetToken]);

  async function handleDelete(readingId: string) {
    setDeletingId(readingId);
    setDeleteError(null);

    try {
      const result = await deleteOdometerReadingAction(vehicleId, readingId);

      if (!result.ok) {
        setDeleteError(result.error ?? "削除に失敗しました");
      }
    } catch {
      // 通信が切れるなど、アクションの中で受けられない失敗。
      setDeleteError("削除に失敗しました。通信状況を確認して、もう一度お試しください");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      id="odometer-readings"
      className="app-card scroll-mt-24 space-y-4"
      aria-labelledby="odometer-readings-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="odometer-readings-title" className="app-section-title">
          走行距離の記録
        </h2>
        {currentOdometerKm != null && (
          <p className="text-sm app-text-muted">現在 {km(currentOdometerKm)}</p>
        )}
      </div>

      <form ref={formRef} action={formAction} className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="odometer-reading-date" className="app-label">
            日付
          </label>
          <input
            id="odometer-reading-date"
            name="date"
            type="date"
            required
            max={today}
            defaultValue={today}
            className="app-input-date"
          />
        </div>
        <div className="min-w-[10rem] flex-1">
          <label htmlFor="odometer-reading-value" className="app-label">
            メーター値（km）
          </label>
          <input
            id="odometer-reading-value"
            name="odometer"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_ODOMETER}
            step={1}
            required
            className="app-input"
          />
        </div>
        <button type="submit" disabled={pending} className="app-btn-primary">
          {pending ? "記録中…" : "記録する"}
        </button>
      </form>

      <div aria-live="polite">
        {state.error && <p className="app-alert-error">{state.error}</p>}
        {state.ok && state.warning && <p className="app-alert-error">{state.warning}</p>}
        {deleteError && <p className="app-alert-error">{deleteError}</p>}
      </div>

      {readings.length > 0 ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs app-text-muted">
              <th scope="col" className="py-2 text-left font-semibold">日付</th>
              <th scope="col" className="py-2 text-right font-semibold">走行距離</th>
              <th scope="col" className="py-2 text-right font-semibold">前回から</th>
              <th scope="col" className="py-2">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {readings.map((reading, index) => {
              const previous = readings[index + 1];
              const diff = previous ? reading.odometer - previous.odometer : null;

              return (
                <tr key={reading.id} className="border-b border-border last:border-0">
                  <td className="py-2.5">{formatDateSlashJa(reading.date)}</td>
                  <td className="py-2.5 text-right tabular-nums">{km(reading.odometer)}</td>
                  <td className="py-2.5 text-right tabular-nums app-text-muted">
                    {diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${km(Math.abs(diff))}`}
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(reading.id)}
                      disabled={deletingId != null}
                      aria-label={`${formatDateSlashJa(reading.date)}の記録を削除`}
                      className="text-sm text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                    >
                      {deletingId === reading.id ? "削除中…" : "削除"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm app-text-muted">まだ記録はありません。</p>
      )}

      <p className="text-xs app-text-subtle">
        給油・メンテナンスで入れた走行距離も「今の走行距離」の計算に使います（この一覧には出しません）。
      </p>
    </section>
  );
}
