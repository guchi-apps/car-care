import { NextResponse } from "next/server";

import { saveAiUsage } from "@/lib/ai-usage/log";
import { getCurrentUser } from "@/lib/auth-user";
import {
  analyzeFuelReceipt,
  FuelReceiptError,
  getAnthropicApiKey,
} from "@/lib/fuel-receipt/analyze";

// 画面側で縮小してから送る。これを超えるのは縮小を通っていない送信
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function errorResponse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/** 給油レシートの画像（JPEG の生バイト）を読み取って、入力値を返す（#412）。何も保存しない。 */
export async function POST(request: Request) {
  if (!(await getCurrentUser())) {
    return errorResponse(401, "ログインが必要です。");
  }

  const apiKey = getAnthropicApiKey();
  if (!apiKey) {
    return errorResponse(503, "レシートの読み取りは、この環境では使えません。");
  }

  if (request.headers.get("content-type") !== "image/jpeg") {
    return errorResponse(415, "JPEG の画像を送ってください。");
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) {
    return errorResponse(413, "画像が大きすぎます。別の写真で試してください。");
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    return errorResponse(413, "画像が大きすぎます。別の写真で試してください。");
  }

  try {
    const reading = await analyzeFuelReceipt(
      { base64: bytes.toString("base64"), mediaType: "image/jpeg" },
      apiKey,
      (records) => saveAiUsage("fuel-receipt", records),
    );
    return NextResponse.json(
      { reading },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof FuelReceiptError && error.kind === "unreadable") {
      return errorResponse(
        422,
        "給油のレシートとして読み取れませんでした。全体が写る写真で試すか、手で入力してください。",
      );
    }

    // message は種類だけ（status・例外名）。画像や読み取った中身は出さない
    console.error(
      "[car-care] fuel receipt analysis failed:",
      error instanceof FuelReceiptError ? error.message : "unexpected error",
    );
    return errorResponse(
      502,
      "読み取りに失敗しました。少し待ってからもう一度試すか、手で入力してください。",
    );
  }
}
