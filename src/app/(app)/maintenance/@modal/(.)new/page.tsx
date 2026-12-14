import Link from "next/link";

import { AppIconBadge } from "@/components/app-icon";
import { MaintenanceForm } from "@/components/maintenance-form";
import { MaintenanceModal } from "@/components/maintenance-modal";
import { getCurrentUser } from "@/lib/auth-user";
import { ensureMaintenanceCategoriesForUser } from "@/lib/maintenance-categories";
import {
  listMaintenanceLogsForVehicle,
  serializeMaintenanceLogsForClient,
} from "@/lib/maintenance-logs";
import { getMountedTireId } from "@/lib/tire-stats";
import { listTiresForVehicle } from "@/lib/tires";
import { getActiveVehicle } from "@/lib/vehicles";

// /maintenance から /maintenance/new へ移ったときだけ、全画面ページの代わりに一覧の上へ重ねる（#350）。
export default async function MaintenanceNewModalPage() {
  const user = await getCurrentUser();
  const userId = user?.id;
  const activeVehicle = userId ? await getActiveVehicle(userId) : null;

  if (!userId || !activeVehicle) {
    return (
      <MaintenanceModal>
        <section className="text-center">
          <AppIconBadge name="car" tone="slate" className="mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            使用中の車両がありません
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            メンテナンス記録を始めるには、まず車両を登録して使用中に設定してください。
          </p>
          <Link href="/vehicles" className="app-btn-primary mt-4">
            車両を登録する
          </Link>
        </section>
      </MaintenanceModal>
    );
  }

  const categories = await ensureMaintenanceCategoriesForUser(userId);

  const [tires, maintenanceLogs] = await Promise.all([
    listTiresForVehicle(userId, activeVehicle.id),
    listMaintenanceLogsForVehicle(userId, activeVehicle.id),
  ]);
  const mountedTireId = getMountedTireId(
    serializeMaintenanceLogsForClient(maintenanceLogs ?? []),
  );

  return (
    <MaintenanceModal>
      <MaintenanceForm
        vehicleId={activeVehicle.id}
        categories={categories}
        tires={tires}
        mountedTireId={mountedTireId}
      />
    </MaintenanceModal>
  );
}
