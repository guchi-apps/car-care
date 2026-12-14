import { prisma } from "@/lib/prisma";
import { computeFuelDashboardStats } from "@/lib/fuel-stats";
import { listMaintenanceLogsForVehicle } from "@/lib/maintenance-logs";
import { estimateCurrentOdometerKm } from "@/lib/maintenance-stats";
import { listOdometerReadingsForVehicle } from "@/lib/odometer-readings";
import { getVehicleForUser } from "@/lib/vehicles";

export type { FuelLogClientRecord, FuelLogRecord } from "@/lib/fuel-types";
export { serializeFuelLogForClient, serializeFuelLogsForClient } from "@/lib/fuel-types";

export type FuelLogInput = {
  date: Date;
  distanceKm: number;
  odometer?: number | null;
  fuelAmount: number;
  pricePerLiter: number;
  totalCost: number;
  isFull: boolean;
  gasStationName: string;
  gasStationBrands: string;
  gasStationOsmId?: string | null;
};

function buildFuelLogData(input: FuelLogInput) {
  return {
    date: input.date,
    distanceKm: input.distanceKm,
    odometer: input.odometer ?? null,
    fuelAmount: input.fuelAmount,
    pricePerLiter: input.pricePerLiter,
    totalCost: input.totalCost,
    isFull: input.isFull,
    gasStationName: input.gasStationName,
    gasStationBrands: input.gasStationBrands,
    gasStationOsmId: input.gasStationOsmId ?? null,
  };
}

export async function listFuelLogsForVehicle(userId: string, vehicleId: string) {
  const vehicle = await getVehicleForUser(userId, vehicleId);

  if (!vehicle) {
    return null;
  }

  return prisma.fuelLog.findMany({
    where: { vehicleId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

export async function getFuelLogForUser(userId: string, fuelLogId: string) {
  return prisma.fuelLog.findFirst({
    where: {
      id: fuelLogId,
      vehicle: { userId },
    },
  });
}

export async function createFuelLog(
  userId: string,
  vehicleId: string,
  input: FuelLogInput,
) {
  const vehicle = await getVehicleForUser(userId, vehicleId);

  if (!vehicle) {
    return null;
  }

  return prisma.fuelLog.create({
    data: {
      vehicleId,
      ...buildFuelLogData(input),
    },
  });
}

export async function updateFuelLog(
  userId: string,
  fuelLogId: string,
  input: FuelLogInput,
) {
  const existing = await getFuelLogForUser(userId, fuelLogId);

  if (!existing) {
    return null;
  }

  return prisma.fuelLog.update({
    where: { id: fuelLogId },
    data: buildFuelLogData(input),
  });
}

export async function deleteFuelLog(userId: string, fuelLogId: string) {
  const existing = await getFuelLogForUser(userId, fuelLogId);

  if (!existing) {
    return false;
  }

  await prisma.fuelLog.delete({
    where: { id: fuelLogId },
  });

  return true;
}

export async function deleteFuelLogs(userId: string, fuelLogIds: string[]) {
  if (fuelLogIds.length === 0) {
    return 0;
  }

  const uniqueIds = [...new Set(fuelLogIds)];

  const result = await prisma.fuelLog.deleteMany({
    where: {
      id: { in: uniqueIds },
      vehicle: { userId },
    },
  });

  return result.count;
}

export async function getFuelDashboardForVehicle(
  userId: string,
  vehicleId: string,
) {
  const vehicle = await getVehicleForUser(userId, vehicleId);
  const logs = await listFuelLogsForVehicle(userId, vehicleId);

  if (!vehicle || !logs) {
    return null;
  }

  const stats = computeFuelDashboardStats(logs, vehicle.initialOdometer);

  // 総走行距離はホーム・メンテナンスと同じ推定にそろえる（#376）。
  // 給油記録だけで出すと、走行距離の記録や整備の値を入れた直後に画面ごとに食い違う。
  const [maintenanceLogs, readings] = await Promise.all([
    listMaintenanceLogsForVehicle(userId, vehicleId),
    listOdometerReadingsForVehicle(userId, vehicleId),
  ]);

  return {
    ...stats,
    totalOdometerKm: estimateCurrentOdometerKm(
      logs.map((log) => ({
        date: log.date,
        odometer: log.odometer,
        distanceKm: Number(log.distanceKm),
      })),
      maintenanceLogs ?? [],
      vehicle.initialOdometer,
      readings,
    ),
  };
}
