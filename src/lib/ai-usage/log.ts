/** AI の使用量の保存と読み出し（#424）。サーバー専用。 */

import {
  LAST_7D_MS,
  type AiFeature,
  type AiUsageRecord,
  type AiUsageRow,
} from "@/lib/ai-usage/usage";
import { prisma } from "@/lib/prisma";

/**
 * 記録に失敗しても投げない。課金済みの読み取り結果を、記録できなかっただけで捨てないため。
 */
export async function saveAiUsage(
  feature: AiFeature,
  records: AiUsageRecord[],
): Promise<void> {
  try {
    await prisma.aiUsageLog.createMany({
      data: records.map((record) => ({ feature, ...record })),
    });
  } catch (error) {
    console.error(
      "[car-care] ai usage log failed:",
      error instanceof Error ? error.name : "unknown error",
    );
  }
}

export async function loadAiUsageRows(now: Date): Promise<AiUsageRow[]> {
  return prisma.aiUsageLog.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - LAST_7D_MS) } },
  });
}
