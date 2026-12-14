import type { AideData } from "@/lib/aide-data/query";
import { serializeMaintenanceLogsForClient } from "@/lib/maintenance-types";
import { prisma } from "@/lib/prisma";

/** 秘書向け API が読む、1利用者ぶんのデータ（#368）。読み取りだけで、分類の初期登録もしない。 */
export async function loadAideData(email: string): Promise<AideData | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      vehicles: {
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
        include: {
          fuelLogs: true,
          odometerReadings: { select: { date: true, odometer: true } },
          maintenanceLogs: {
            include: { category: { select: { id: true, name: true } } },
          },
        },
      },
      maintenanceCategories: { orderBy: { displayOrder: "asc" } },
    },
  });

  if (!user) return null;

  return {
    vehicles: user.vehicles.map((vehicle) => ({
      ...vehicle,
      fuelLogs: vehicle.fuelLogs.map((log) => ({
        ...log,
        distanceKm: Number(log.distanceKm),
        fuelAmount: Number(log.fuelAmount),
      })),
      maintenanceLogs: serializeMaintenanceLogsForClient(vehicle.maintenanceLogs),
    })),
    categories: user.maintenanceCategories,
  };
}
