import Link from "next/link";

import { AppIconBadge } from "@/components/app-icon";
import { FuelForm } from "@/components/fuel-form";
import { FuelModal } from "@/components/fuel-modal";
import { getCurrentUser } from "@/lib/auth-user";
import { listFuelLogsForVehicle } from "@/lib/fuel-logs";
import { getPreviousOdometer, serializeFuelLogsForClient } from "@/lib/fuel-types";
import { isFuelReceiptAvailable } from "@/lib/fuel-receipt/analyze";
import { ensureGasStationBrandsForUser } from "@/lib/gas-station-brands";
import {
  listKnownGasStationsForUser,
  listPickerGasStationsForUser,
  syncRegisteredGasStationsFromFuelLogs,
} from "@/lib/registered-gas-stations";
import { getActiveVehicle } from "@/lib/vehicles";

// /fuel から /fuel/new へ移ったときだけ、全画面ページの代わりに一覧の上へ重ねる（#333）。
export default async function FuelNewModalPage() {
  const user = await getCurrentUser();
  const userId = user?.id;
  const activeVehicle = userId ? await getActiveVehicle(userId) : null;

  if (!userId || !activeVehicle) {
    return (
      <FuelModal>
        <section className="text-center">
          <AppIconBadge name="car" tone="slate" className="mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            使用中の車両がありません
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            給油記録を始めるには、まず車両を登録して使用中に設定してください。
          </p>
          <Link href="/vehicles" className="app-btn-primary mt-4">
            車両を登録する
          </Link>
        </section>
      </FuelModal>
    );
  }

  const fuelLogs = await listFuelLogsForVehicle(userId, activeVehicle.id);
  const clientFuelLogs = fuelLogs ? serializeFuelLogsForClient(fuelLogs) : [];
  const previousOdometer = getPreviousOdometer(
    clientFuelLogs,
    activeVehicle.initialOdometer,
  );

  await syncRegisteredGasStationsFromFuelLogs(userId);
  const knownGasStations = await listKnownGasStationsForUser(userId);
  const pickerGasStations = await listPickerGasStationsForUser(userId);
  const gasStationBrands = await ensureGasStationBrandsForUser(userId);

  return (
    <FuelModal>
      <FuelForm
        vehicleId={activeVehicle.id}
        receiptEnabled={isFuelReceiptAvailable()}
        fuelLogs={clientFuelLogs}
        previousOdometer={previousOdometer}
        knownGasStations={knownGasStations}
        pickerGasStations={pickerGasStations}
        gasStationBrands={gasStationBrands}
      />
    </FuelModal>
  );
}
