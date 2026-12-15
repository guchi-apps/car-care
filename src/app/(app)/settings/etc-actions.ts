"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth-user";
import { importEtcUsages, isEtcAvailableFor, saveEtcSetting } from "@/lib/etc/sync";

export type EtcActionState = {
  ok: boolean;
  error?: string;
  message?: string;
};

async function requireEtcUser() {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "認証が必要です" } as const;
  }

  if (!(await isEtcAvailableFor(user.email))) {
    return { error: "このアカウントではETC利用明細の取り込みを利用できません" } as const;
  }

  return { user } as const;
}

export async function updateEtcSettingAction(
  _prevState: EtcActionState,
  formData: FormData,
): Promise<EtcActionState> {
  try {
    const authorized = await requireEtcUser();

    if ("error" in authorized) {
      return { ok: false, error: authorized.error };
    }

    const vehicleId = String(formData.get("vehicleId") ?? "") || null;

    if (!(await saveEtcSetting(authorized.user.id, vehicleId))) {
      return { ok: false, error: "車両が見つかりません" };
    }

    revalidatePath("/settings");

    return { ok: true, message: "保存しました" };
  } catch (error) {
    console.error("[etc] 設定の保存に失敗:", error);
    return { ok: false, error: "設定の保存に失敗しました" };
  }
}

export async function importEtcUsagesAction(): Promise<EtcActionState> {
  try {
    const authorized = await requireEtcUser();

    if ("error" in authorized) {
      return { ok: false, error: authorized.error };
    }

    const result = await importEtcUsages(authorized.user.id);
    revalidatePath("/settings");

    switch (result.status) {
      case "imported": {
        const summary = `追加${result.created}件・更新${result.updated}件・削除${result.removed}件`;
        const note = result.stale ? "（取得元の情報が古いため、最新の利用は未反映の可能性があります）" : "";
        return { ok: true, message: `取り込みました。${summary}${note}` };
      }
      case "empty":
        return { ok: false, error: "取得元にまだ明細がありません。時間をおいて試してください" };
      case "not-configured":
        return { ok: false, error: "紐付ける車両を選んで保存してください" };
      case "failed":
        return { ok: false, error: "取り込みに失敗しました" };
    }
  } catch (error) {
    console.error("[etc] 取り込みに失敗:", error);
    return { ok: false, error: "取り込みに失敗しました" };
  }
}
