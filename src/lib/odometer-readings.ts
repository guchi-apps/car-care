import { prisma } from "@/lib/prisma";
import { getVehicleForUser } from "@/lib/vehicles";

export type OdometerReadingRecord = {
  id: string;
  date: Date;
  odometer: number;
};

const readingSelect = { id: true, date: true, odometer: true } as const;

/** 新しい順。同じ日なら大きい値（後から入れたもの）を先にする。 */
export async function listOdometerReadingsForVehicle(
  userId: string,
  vehicleId: string,
): Promise<OdometerReadingRecord[]> {
  return prisma.odometerReading.findMany({
    where: { vehicleId, vehicle: { userId } },
    select: readingSelect,
    orderBy: [{ date: "desc" }, { odometer: "desc" }, { createdAt: "desc" }],
  });
}

export async function createOdometerReading(
  userId: string,
  vehicleId: string,
  input: { date: Date; odometer: number },
) {
  const vehicle = await getVehicleForUser(userId, vehicleId);

  if (!vehicle) {
    return null;
  }

  return prisma.odometerReading.create({
    data: { vehicleId, ...input },
    select: readingSelect,
  });
}

export async function deleteOdometerReading(userId: string, readingId: string) {
  const result = await prisma.odometerReading.deleteMany({
    where: { id: readingId, vehicle: { userId } },
  });

  return result.count > 0;
}
