"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import {
  createFuelLogAction,
  type FuelActionState,
} from "@/app/(app)/fuel/actions";
import { FuelFormFields } from "@/components/fuel-form-fields";
import { FuelLogConfirmPanel } from "@/components/fuel-log-confirm-panel";
import { useFuelModalClose } from "@/components/fuel-modal";
import type { GasStationBrandRecord } from "@/lib/gas-station-brand-types";
import type { FuelLogClientRecord } from "@/lib/fuel-types";
import type { KnownGasStation } from "@/lib/gas-stations";

const initialState: FuelActionState = { ok: false };

type FuelFormProps = {
  vehicleId: string;
  receiptEnabled: boolean;
  fuelLogs: FuelLogClientRecord[];
  previousOdometer?: number | null;
  knownGasStations?: KnownGasStation[];
  pickerGasStations?: KnownGasStation[];
  gasStationBrands: GasStationBrandRecord[];
};

export function FuelForm({
  vehicleId,
  receiptEnabled,
  fuelLogs,
  previousOdometer = null,
  knownGasStations = [],
  pickerGasStations = [],
  gasStationBrands,
}: FuelFormProps) {
  const router = useRouter();
  const closeModal = useFuelModalClose();
  const boundAction = createFuelLogAction.bind(null, vehicleId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);
  const [formKey, setFormKey] = useState("new");
  const [dismissedConfirmationToken, setDismissedConfirmationToken] = useState<
    number | null
  >(null);

  const showConfirmation =
    state.ok &&
    state.registered &&
    state.resetToken != null &&
    state.resetToken !== dismissedConfirmationToken;

  useEffect(() => {
    if (showConfirmation) {
      router.refresh();
    }
  }, [showConfirmation, router]);

  if (showConfirmation && state.registered) {
    return (
      <FuelLogConfirmPanel
        summary={state.registered}
        kakeibo={state.kakeibo}
        onClose={closeModal ?? undefined}
        onRecordAnother={() => {
          setDismissedConfirmationToken(state.resetToken ?? null);
          setFormKey(String(Date.now()));
        }}
      />
    );
  }

  return (
    <section className={closeModal ? undefined : "app-card"}>
      {!closeModal && <h2 className="app-section-title">給油情報を入力</h2>}
      <p className={closeModal ? "text-sm text-slate-500" : "mt-1 text-sm text-slate-500"}>
        前回給油からの距離を入力するとオドメーターが、満タン給油時は前回の満タンからの距離と給油量で燃費が自動計算されます。
      </p>

      <form action={formAction} className="mt-5 space-y-4">
        <FuelFormFields
          key={formKey}
          receiptEnabled={receiptEnabled}
          fuelLogs={fuelLogs}
          previousOdometer={previousOdometer}
          knownGasStations={knownGasStations}
          pickerGasStations={pickerGasStations}
          gasStationBrands={gasStationBrands}
        />

        {state.error && <p className="app-alert-error">{state.error}</p>}

        <button
          type="submit"
          disabled={pending}
          className="app-btn-primary flex w-full bg-amber-600 py-3 hover:opacity-90 dark:bg-amber-500"
        >
          {pending ? "登録中..." : "給油を記録する"}
        </button>
      </form>
    </section>
  );
}
