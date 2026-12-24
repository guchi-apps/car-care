"use client";

import { useActionState, useEffect, useRef } from "react";

import {
  createMaintenanceLogAction,
  type MaintenanceActionState,
} from "@/app/(app)/maintenance/actions";
import { MaintenanceFormFields } from "@/components/maintenance-form-fields";
import { useMaintenanceModalClose } from "@/components/maintenance-modal";
import type { MaintenanceCategoryRecord } from "@/lib/maintenance-category-types";
import type { TireRecord } from "@/lib/tire-stats";

const initialState: MaintenanceActionState = { ok: false };

type MaintenanceFormProps = {
  vehicleId: string;
  categories: MaintenanceCategoryRecord[];
  tires: TireRecord[];
  mountedTireId: string | null;
};

export function MaintenanceForm({
  vehicleId,
  categories,
  tires,
  mountedTireId,
}: MaintenanceFormProps) {
  const closeModal = useMaintenanceModalClose();
  const boundAction = createMaintenanceLogAction.bind(null, vehicleId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      // 閉じて一覧へ戻る。
      closeModal();
    }
  }, [state.ok, closeModal]);

  return (
    <section>
      <form ref={formRef} action={formAction} className="space-y-4">
        <MaintenanceFormFields
          categories={categories}
          tires={tires}
          mountedTireId={mountedTireId}
        />

        {state.error && <p className="app-alert-error">{state.error}</p>}

        <button
          type="submit"
          disabled={pending || categories.length === 0}
          className="app-btn-primary flex w-full bg-violet-600 py-3 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-violet-500"
        >
          {pending ? "登録中..." : "メンテナンスを記録する"}
        </button>
      </form>
    </section>
  );
}
