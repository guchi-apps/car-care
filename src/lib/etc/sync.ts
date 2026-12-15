/**
 * ETC の利用明細の取り込みと、取り込み先の車両の設定（#388）。
 *
 * 明細は家計簿の持ち主のものなので、家計簿連携と同じ許可アカウント（`ZAIM_ALLOWED_EMAILS`）にだけ
 * 出し、定期取り込みもそのアカウントの分だけ行う。
 */

import { fetchEtcSnapshot, isEtcTokenAvailable } from "@/lib/etc/client";
import { reconcileEtcUsages } from "@/lib/etc/reconcile";
import { isKakeiboAllowedEmail } from "@/lib/kakeibo/config";
import { prisma } from "@/lib/prisma";

/** 画面に「ETC利用明細」を出してよいか。 */
export async function isEtcAvailableFor(email: string | null | undefined): Promise<boolean> {
  // 許可されていないアカウントでは共有トークンを取りに行かない。
  if (!isKakeiboAllowedEmail(email)) return false;

  return isEtcTokenAvailable();
}

/**
 * 車両を削除すると一緒に消える ETC のデータ（削除の確認画面の案内用）。
 * 共有トークンが取れない環境でも取り込み済みの明細は残るので、許可の判定ではなく実データで見る。
 */
export async function getVehicleEtcData(
  vehicleId: string,
): Promise<{ hasUsages: boolean; isImportTarget: boolean }> {
  const [usageCount, settingCount] = await Promise.all([
    prisma.etcUsage.count({ where: { vehicleId } }),
    prisma.etcSetting.count({ where: { vehicleId } }),
  ]);

  return { hasUsages: usageCount > 0, isImportTarget: settingCount > 0 };
}

export type EtcSettingView = {
  vehicleId: string | null;
  lastImportedAt: Date | null;
  /** 本人の車両に取り込み済みの件数。 */
  usageCount: number;
};

export async function getEtcSettingView(userId: string): Promise<EtcSettingView> {
  const [setting, usageCount] = await Promise.all([
    prisma.etcSetting.findUnique({
      where: { userId },
      select: { vehicleId: true, lastImportedAt: true },
    }),
    prisma.etcUsage.count({ where: { vehicle: { userId } } }),
  ]);

  return {
    vehicleId: setting?.vehicleId ?? null,
    lastImportedAt: setting?.lastImportedAt ?? null,
    usageCount,
  };
}

/** `vehicleId` が null なら取り込みをやめる。本人の車両でなければ false。 */
export async function saveEtcSetting(userId: string, vehicleId: string | null): Promise<boolean> {
  if (vehicleId === null) {
    await prisma.etcSetting.deleteMany({ where: { userId } });
    return true;
  }

  const owned = await prisma.vehicle.findFirst({
    where: { id: vehicleId, userId },
    select: { id: true },
  });
  if (!owned) return false;

  await prisma.etcSetting.upsert({
    where: { userId },
    create: { userId, vehicleId },
    update: { vehicleId },
  });
  return true;
}

export type EtcImportResult =
  | { status: "imported"; created: number; updated: number; removed: number; stale: boolean }
  /** AIDE がまだ一度も巡回していない。 */
  | { status: "empty" }
  | { status: "not-configured" }
  | { status: "failed" };

/** 失敗しても例外を投げない。取り込み済みの明細はそのまま残る。 */
export async function importEtcUsages(userId: string): Promise<EtcImportResult> {
  try {
    const setting = await prisma.etcSetting.findUnique({
      where: { userId },
      select: { vehicleId: true },
    });
    if (!setting) return { status: "not-configured" };

    const snapshot = await fetchEtcSnapshot();
    if (snapshot.empty) return { status: "empty" };

    const existing = await prisma.etcUsage.findMany({
      where: { vehicle: { userId } },
      select: { zaimMoneyId: true, date: true, amount: true, section: true },
    });
    const changes = reconcileEtcUsages(
      snapshot,
      existing.map((row) => ({ ...row, date: row.date.toISOString().slice(0, 10) })),
    );

    // 追加した行だけを今の車両へ入れる。取り込み済みの行は車両を移さない。
    // 手動と定期が重なっても、明細id の一意制約と skipDuplicates で1件のまま。
    const [created] = await prisma.$transaction([
      prisma.etcUsage.createMany({
        data: changes.create.map((row) => ({
          ...row,
          date: new Date(`${row.date}T00:00:00.000Z`),
          vehicleId: setting.vehicleId,
        })),
        skipDuplicates: true,
      }),
      ...changes.update.map((row) =>
        prisma.etcUsage.updateMany({
          where: { zaimMoneyId: row.zaimMoneyId, vehicle: { userId } },
          data: {
            date: new Date(`${row.date}T00:00:00.000Z`),
            amount: row.amount,
            section: row.section,
          },
        }),
      ),
      prisma.etcUsage.deleteMany({
        where: { zaimMoneyId: { in: changes.remove }, vehicle: { userId } },
      }),
      prisma.etcSetting.updateMany({
        where: { userId },
        data: { lastImportedAt: new Date() },
      }),
    ]);

    return {
      status: "imported",
      created: created.count,
      updated: changes.update.length,
      removed: changes.remove.length,
      stale: snapshot.stale,
    };
  } catch (error) {
    // 区間などの中身はログに出さない（Prisma のエラー文には入力値が入ることがある）。
    console.error("[etc] 取り込みに失敗:", error instanceof Error ? error.name : "unknown error");
    return { status: "failed" };
  }
}

/** 定期取り込み（src/instrumentation.ts）。取り込み先を設定した許可アカウントの分だけ読む。 */
export async function runScheduledEtcImport(): Promise<void> {
  try {
    const settings = await prisma.etcSetting.findMany({
      select: { userId: true, user: { select: { email: true } } },
    });

    for (const { userId, user } of settings) {
      if (await isEtcAvailableFor(user.email)) await importEtcUsages(userId);
    }
  } catch (error) {
    console.error("[etc] 定期取り込みに失敗:", error instanceof Error ? error.name : "unknown error");
  }
}
