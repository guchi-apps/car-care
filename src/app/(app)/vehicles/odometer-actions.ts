"use server";

import { revalidatePath } from "next/cache";

import { requireUserId } from "@/lib/auth-user";
import { MAX_DISTANCE_KM, MAX_ODOMETER } from "@/lib/fuel-constants";
import { listFuelLogsForVehicle } from "@/lib/fuel-logs";
import { listMaintenanceLogsForVehicle } from "@/lib/maintenance-logs";
import { estimateCurrentOdometerKm } from "@/lib/maintenance-stats";
import {
  createOdometerReading,
  deleteOdometerReading,
  listOdometerReadingsForVehicle,
} from "@/lib/odometer-readings";
import {
  findLastFuel,
  odometerFromLastFuel,
} from "@/lib/odometer-summary";
import { formatDateForInput, formatOdometer } from "@/lib/vehicle-display";
import { getVehicleForUser } from "@/lib/vehicles";

export type OdometerActionState = {
  ok: boolean;
  error?: string;
  /** 保存はしたが、確かめてほしいこと（前回より小さい値など）。 */
  warning?: string;
  resetToken?: number;
  /** 保存した総走行距離。 */
  odometer?: number;
};

function parseDate(value: FormDataEntryValue | null) {
  const today = formatDateForInput(new Date());
  const text = String(value ?? "").trim() || today;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return { error: "日付の形式が正しくありません" } as const;
  }

  if (text > today) {
    return { error: "未来の日付は記録できません" } as const;
  }

  // 給油・整備と同じく正午（日本時間）で持つ。
  const parsed = new Date(`${text}T12:00:00+09:00`);

  if (Number.isNaN(parsed.getTime())) {
    return { error: "日付の形式が正しくありません" } as const;
  }

  return { value: parsed } as const;
}

function parseOdometer(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();

  if (!text) {
    return { error: "今の総走行距離を入力してください" } as const;
  }

  const parsed = Number(text);

  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_ODOMETER) {
    return {
      error: `走行距離は1〜${MAX_ODOMETER.toLocaleString("ja-JP")}の整数で入力してください`,
    } as const;
  }

  return { value: parsed } as const;
}

function parseDistanceSinceFuel(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  const parsed = Number(text);

  if (
    !/^\d+(\.\d)?$/.test(text) ||
    parsed <= 0 ||
    parsed > MAX_DISTANCE_KM
  ) {
    return {
      error: `前回の給油からの距離は${MAX_DISTANCE_KM.toLocaleString("ja-JP")}km以下の数値で入力してください（小数点1桁まで）`,
    } as const;
  }

  return { value: parsed } as const;
}

function revalidateOdometerPaths(vehicleId: string) {
  revalidatePath("/odometer");
  revalidatePath("/fuel");
  revalidatePath("/maintenance");
  revalidatePath(`/vehicles/${vehicleId}`);
}

export async function createOdometerReadingAction(
  vehicleId: string,
  _prevState: OdometerActionState,
  formData: FormData,
): Promise<OdometerActionState> {
  try {
    const userId = await requireUserId();
    const vehicle = await getVehicleForUser(userId, vehicleId);

    if (!vehicle) {
      return { ok: false, error: "車両が見つかりません" };
    }

    const date = parseDate(formData.get("date"));
    if ("error" in date) {
      return { ok: false, error: date.error };
    }

    // 「前回の給油からの距離」で入力したときは distanceSinceFuel が来る（#458）
    const byDistance = formData.has("distanceSinceFuel");
    const input = byDistance
      ? parseDistanceSinceFuel(formData.get("distanceSinceFuel"))
      : parseOdometer(formData.get("odometer"));
    if ("error" in input) {
      return { ok: false, error: input.error };
    }

    // 記録前の推定値と比べる。メーターの読み違いを直すために小さい値を入れることも
    // あるので、保存は止めずに知らせるだけにする。
    const [fuelLogs, maintenanceLogs, readings] = await Promise.all([
      listFuelLogsForVehicle(userId, vehicleId),
      listMaintenanceLogsForVehicle(userId, vehicleId),
      listOdometerReadingsForVehicle(userId, vehicleId),
    ]);
    // 基準の値は画面から受け取らず、保存されている給油記録から取る
    let odometer = input.value;
    if (byDistance) {
      const base = findLastFuel(fuelLogs ?? [])?.odometer;
      if (base == null) {
        return {
          ok: false,
          error: "直近の給油に総走行距離が無いため、今の総走行距離で入力してください",
        };
      }
      odometer = odometerFromLastFuel(base, input.value);
      if (odometer > MAX_ODOMETER) {
        return {
          ok: false,
          error: `走行距離は${MAX_ODOMETER.toLocaleString("ja-JP")}km以下にしてください`,
        };
      }
    }

    const before = estimateCurrentOdometerKm(
      (fuelLogs ?? []).map((log) => ({
        date: log.date,
        odometer: log.odometer,
        distanceKm: Number(log.distanceKm),
      })),
      maintenanceLogs ?? [],
      vehicle.initialOdometer,
      readings,
    );

    const created = await createOdometerReading(userId, vehicleId, {
      date: date.value,
      odometer,
    });

    if (!created) {
      return { ok: false, error: "走行距離の記録に失敗しました" };
    }

    revalidateOdometerPaths(vehicleId);

    return {
      ok: true,
      warning:
        before != null && odometer < before
          ? `これまでの記録（${formatOdometer(before)}）より小さい値で記録しました。入力の誤りなら履歴から削除してください`
          : undefined,
      resetToken: Date.now(),
      odometer,
    };
  } catch {
    return { ok: false, error: "走行距離の記録に失敗しました" };
  }
}

export async function deleteOdometerReadingAction(
  vehicleId: string,
  readingId: string,
): Promise<OdometerActionState> {
  try {
    const userId = await requireUserId();
    // 対象が無くても成功にして画面を更新する。削除の応答が通信で失われた後の再試行では、
    // 記録はもう消えていて、更新しないと画面に行が残り続ける（#397）。
    await deleteOdometerReading(userId, readingId);

    revalidateOdometerPaths(vehicleId);

    return { ok: true, resetToken: Date.now() };
  } catch {
    return { ok: false, error: "記録の削除に失敗しました" };
  }
}
