import { prisma } from "@/lib/prisma";
import type { TireRecord } from "@/lib/tire-stats";
import { getVehicleForUser } from "@/lib/vehicles";

export type TireInput = Pick<
  TireRecord,
  "name" | "lifeKm" | "initialKm" | "isRetired"
>;

const tireSelect = {
  id: true,
  name: true,
  lifeKm: true,
  initialKm: true,
  isRetired: true,
} as const;

export async function listTiresForVehicle(
  userId: string,
  vehicleId: string,
): Promise<TireRecord[]> {
  return prisma.tire.findMany({
    where: { vehicleId, vehicle: { userId } },
    select: tireSelect,
    orderBy: [{ createdAt: "asc" }],
  });
}

export async function createTire(
  userId: string,
  vehicleId: string,
  input: TireInput,
) {
  const vehicle = await getVehicleForUser(userId, vehicleId);

  if (!vehicle) {
    return null;
  }

  return prisma.tire.create({ data: { vehicleId, ...input } });
}

export async function updateTire(
  userId: string,
  tireId: string,
  input: TireInput,
) {
  const result = await prisma.tire.updateMany({
    where: { id: tireId, vehicle: { userId } },
    data: input,
  });

  return result.count > 0;
}

/**
 * 装着の記録があるタイヤは消さない。消すと前後のタイヤの距離がつながってしまうため、
 * 使用終了にしてもらう（外部キーは車両の削除を妨げないよう SET NULL）。
 */
export async function deleteTire(userId: string, tireId: string) {
  const tire = await prisma.tire.findFirst({
    where: { id: tireId, vehicle: { userId } },
    select: { _count: { select: { maintenanceLogs: true } } },
  });

  if (!tire) {
    return { error: "タイヤが見つかりません" } as const;
  }

  if (tire._count.maintenanceLogs > 0) {
    return {
      error:
        "メンテナンス記録で使っているタイヤは削除できません。使わなくなった場合は「使用終了」にしてください",
    } as const;
  }

  await prisma.tire.delete({ where: { id: tireId } });

  return { ok: true } as const;
}

/**
 * 整備記録に指定できるタイヤか。その車両のもので、使用終了なら、
 * もともとその記録が指していた場合だけ許す。
 */
export async function canAssignTire(
  vehicleId: string,
  tireId: string,
  currentTireId: string | null = null,
) {
  const tire = await prisma.tire.findFirst({
    where: { id: tireId, vehicleId },
    select: { isRetired: true },
  });

  return tire != null && (!tire.isRetired || tireId === currentTireId);
}
