import { AppHeader } from "@/components/app-header";
import { AppIconBadge } from "@/components/app-icon";
import { AppPage } from "@/components/app-page";
import { VehicleDeleteForm } from "@/components/vehicle-delete-form";
import { VehicleDetails } from "@/components/vehicle-details";
import { getVehicleEtcData } from "@/lib/etc/sync";
import { getVehicleForSession } from "@/lib/vehicle-page";

type VehicleDeletePageProps = {
  params: Promise<{ id: string }>;
};

export default async function VehicleDeletePage({
  params,
}: VehicleDeletePageProps) {
  const { id } = await params;
  const { vehicle } = await getVehicleForSession(id);
  const etc = await getVehicleEtcData(vehicle.id);

  return (
    <main className="flex min-h-full flex-1 flex-col">
      <AppHeader
        title="車両を削除"
        backHref={`/vehicles/${vehicle.id}`}
        backLabel="詳細に戻る"
      />

      <AppPage>
        <section className="app-card">
          <div className="flex items-start gap-3">
            <AppIconBadge name="alert" tone="red" />
            <div>
              <h2 className="app-section-title">この車両を削除しますか？</h2>
              <p className="mt-2 text-sm leading-relaxed app-text-subtle">
                「{vehicle.name}」を削除すると、関連する給油記録・メンテナンス記録・タイヤ・走行距離の記録
                {etc.hasUsages && "・ETC利用明細"}もすべて削除されます。
                {etc.isImportTarget &&
                  "ETC利用明細の取り込み先の設定も解除され、取り込みが止まります。"}
                この操作は取り消せません。
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-900/40">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide app-text-subtle">
              削除対象
            </p>
            <VehicleDetails vehicle={vehicle} />
          </div>

          <VehicleDeleteForm
            vehicleId={vehicle.id}
            cancelHref={`/vehicles/${vehicle.id}`}
          />
        </section>
      </AppPage>
    </main>
  );
}
