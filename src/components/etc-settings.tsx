"use client";

import { useActionState } from "react";

import {
  importEtcUsagesAction,
  updateEtcSettingAction,
  type EtcActionState,
} from "@/app/(app)/settings/etc-actions";
import type { EtcSettingView } from "@/lib/etc/sync";

const initialState: EtcActionState = { ok: false };

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Tokyo",
});

type EtcSettingsProps = {
  setting: EtcSettingView;
  vehicles: { id: string; name: string }[];
};

function ActionResult({ state }: { state: EtcActionState }) {
  if (state.error) return <p className="app-alert-error">{state.error}</p>;
  if (state.ok && state.message) return <p className="app-alert-success">{state.message}</p>;
  return null;
}

export function EtcSettings({ setting, vehicles }: EtcSettingsProps) {
  const [saveState, saveAction, saving] = useActionState(updateEtcSettingAction, initialState);
  const [importState, importAction, importing] = useActionState(
    importEtcUsagesAction,
    initialState,
  );

  return (
    <section className="app-card">
      <h2 className="app-section-title">ETC利用明細</h2>

      <p className="mt-3 text-sm app-text-muted">
        家計簿に連携されたETCの利用明細（日付・金額・区間）を、選んだ車両の記録として自動で取り込みます。
      </p>
      <p className="mt-2 text-xs app-text-subtle">
        取り込めるのは直近の約2か月分からです。車両を変えても、取り込み済みの明細は元の車両に残ります。
      </p>

      <form
        action={saveAction}
        className="mt-4 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-700"
      >
        <div>
          <label htmlFor="etc-vehicle" className="app-label">
            ETC明細を紐付ける車両
          </label>
          <select
            // 保存後のフォームのリセットで、古い選択に戻らないようにする。
            key={setting.vehicleId ?? ""}
            id="etc-vehicle"
            name="vehicleId"
            defaultValue={setting.vehicleId ?? ""}
            className="app-input"
          >
            <option value="">取り込まない</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.name}
              </option>
            ))}
          </select>
        </div>

        <ActionResult state={saveState} />

        <button type="submit" disabled={saving} className="app-btn-primary">
          {saving ? "保存中..." : "設定を保存"}
        </button>
      </form>

      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-700">
        <dl className="space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="app-text-subtle">取り込み済み</dt>
            <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
              {setting.usageCount}件
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="app-text-subtle">最後に取り込んだ日時</dt>
            <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
              {setting.lastImportedAt ? dateTimeFormat.format(setting.lastImportedAt) : "—"}
            </dd>
          </div>
        </dl>

        {setting.vehicleId && (
          <form action={importAction} className="space-y-3">
            <ActionResult state={importState} />
            <button type="submit" disabled={importing} className="app-btn-secondary">
              {importing ? "取り込み中..." : "今すぐ取り込む"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
