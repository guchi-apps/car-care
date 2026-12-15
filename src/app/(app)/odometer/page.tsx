import { AppHeader } from "@/components/app-header";
import { AppPage } from "@/components/app-page";
import { HomeMaintenanceAlerts } from "@/components/home-maintenance-alerts";
import { HomeMonthlyCosts } from "@/components/home-monthly-costs";
import { HomeOdometerCard } from "@/components/home-odometer-card";
import { HomeQuickActions } from "@/components/home-quick-actions";
import { HomeWelcomeCard } from "@/components/home-welcome-card";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { sumEtcAmountsByMonthForVehicle } from "@/lib/etc/usage";
import { listFuelLogsForVehicle } from "@/lib/fuel-logs";
import { ensureMaintenanceCategoriesForUser } from "@/lib/maintenance-categories";
import {
  listMaintenanceLogsForVehicle,
  serializeMaintenanceLogsForClient,
} from "@/lib/maintenance-logs";
import {
  buildMaintenanceChartData,
  computeMaintenanceSchedule,
  getMaintenanceAlerts,
} from "@/lib/maintenance-stats";
import { listOdometerReadingsForVehicle } from "@/lib/odometer-readings";
import { computeOdometerSummary } from "@/lib/odometer-summary";
import { computeVehicleMonthlyCosts } from "@/lib/vehicle-costs";
import { getActiveVehicle, listVehicles } from "@/lib/vehicles";

export default async function OdometerPage() {
  const user = await getCurrentUser();
  const userId = user?.id;

  const [vehicles, activeVehicle, categories] = await Promise.all([
    userId ? listVehicles(userId) : Promise.resolve([]),
    userId ? getActiveVehicle(userId) : Promise.resolve(null),
    userId ? ensureMaintenanceCategoriesForUser(userId) : Promise.resolve([]),
  ]);

  const etcAvailable = await isEtcAvailableFor(user?.email);

  const [fuelLogs, maintenanceLogs, odometerReadings, etcUsages] =
    userId && activeVehicle
      ? await Promise.all([
          listFuelLogsForVehicle(userId, activeVehicle.id),
          listMaintenanceLogsForVehicle(userId, activeVehicle.id),
          listOdometerReadingsForVehicle(userId, activeVehicle.id),
          // 明細が無い車両・許可されていない環境では高速料金の欄ごと出さない（#389）
          etcAvailable
            ? sumEtcAmountsByMonthForVehicle(userId, activeVehicle.id)
            : Promise.resolve([]),
        ])
      : [null, null, [], []];

  const clientMaintenanceLogs = maintenanceLogs
    ? serializeMaintenanceLogsForClient(maintenanceLogs)
    : [];

  const fuelOdometerSamples =
    fuelLogs?.map((log) => ({
      date: log.date,
      odometer: log.odometer,
      distanceKm: Number(log.distanceKm),
    })) ?? [];

  const chartData = activeVehicle
    ? buildMaintenanceChartData(
        categories,
        fuelOdometerSamples,
        clientMaintenanceLogs,
        activeVehicle.initialOdometer,
        odometerReadings,
      )
    : null;

  const odometerSummary = activeVehicle
    ? computeOdometerSummary(
        fuelOdometerSamples,
        clientMaintenanceLogs,
        odometerReadings,
        activeVehicle.initialOdometer,
      )
    : null;

  const schedule = chartData
    ? computeMaintenanceSchedule(
        categories,
        clientMaintenanceLogs,
        chartData.currentOdometerKm,
      )
    : [];

  const maintenanceAlerts = getMaintenanceAlerts(schedule);

  const monthlyCosts = computeVehicleMonthlyCosts(
    fuelLogs ?? [],
    clientMaintenanceLogs,
    etcUsages,
  );

  return (
    <main className="flex min-h-full flex-1 flex-col">
      <AppHeader
        title="走行距離"
      />

      <AppPage className="space-y-6">
        {maintenanceAlerts.length > 0 ? (
          <HomeMaintenanceAlerts alerts={maintenanceAlerts} />
        ) : (
          <HomeWelcomeCard
            activeVehicle={activeVehicle}
            vehicleCount={vehicles.length}
            userName={user?.name}
          />
        )}

        {activeVehicle && odometerSummary && (
          <HomeOdometerCard
            vehicleId={activeVehicle.id}
            vehicleName={activeVehicle.name}
            summary={odometerSummary}
          />
        )}

        <HomeQuickActions />

        <HomeMonthlyCosts {...monthlyCosts} showEtc={etcUsages.length > 0} />
      </AppPage>
    </main>
  );
}
