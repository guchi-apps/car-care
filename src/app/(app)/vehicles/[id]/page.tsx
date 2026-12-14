import Link from "next/link";

import { AppHeader } from "@/components/app-header";
import { AppPage } from "@/components/app-page";
import { OdometerReadingSection } from "@/components/odometer-reading-section";
import { VehicleDetails } from "@/components/vehicle-details";
import { listFuelLogsForVehicle } from "@/lib/fuel-logs";
import { listMaintenanceLogsForVehicle } from "@/lib/maintenance-logs";
import { estimateCurrentOdometerKm } from "@/lib/maintenance-stats";
import { listOdometerReadingsForVehicle } from "@/lib/odometer-readings";
import { getVehicleForSession } from "@/lib/vehicle-page";

type VehicleDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function VehicleDetailPage({
  params,
}: VehicleDetailPageProps) {
  const { id } = await params;
  const { vehicle, user } = await getVehicleForSession(id);

  const [fuelLogs, maintenanceLogs, odometerReadings] = await Promise.all([
    listFuelLogsForVehicle(user.id, vehicle.id),
    listMaintenanceLogsForVehicle(user.id, vehicle.id),
    listOdometerReadingsForVehicle(user.id, vehicle.id),
  ]);

  const currentOdometerKm = estimateCurrentOdometerKm(
    (fuelLogs ?? []).map((log) => ({
      date: log.date,
      odometer: log.odometer,
      distanceKm: Number(log.distanceKm),
    })),
    maintenanceLogs ?? [],
    vehicle.initialOdometer,
    odometerReadings,
  );

  return (
    <main className="flex min-h-full flex-1 flex-col">
      <AppHeader
        title={vehicle.name}
        backHref="/vehicles"
        backLabel="車両一覧"
      />

      <AppPage className="space-y-6">
        <section
          className="app-card p-6"
        >
          <VehicleDetails vehicle={vehicle} />
        </section>

        <OdometerReadingSection
          vehicleId={vehicle.id}
          readings={odometerReadings}
          currentOdometerKm={currentOdometerKm}
        />

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href={`/vehicles/${vehicle.id}/edit`}
            className="app-btn-secondary flex-1 py-3 text-center"
          >
            編集
          </Link>
          <Link
            href={`/vehicles/${vehicle.id}/delete`}
            className="app-btn-danger flex-1 py-3 text-center"
          >
            削除
          </Link>
        </div>
      </AppPage>
    </main>
  );
}
