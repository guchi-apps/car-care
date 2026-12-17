"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { FuelReceiptReading } from "@/lib/fuel-receipt/types";

const MAX_EDGE_PX = 2000;

/** 送る前に縮小して JPEG にする。撮ったままの写真は大きく、HEIC のこともある。 */
async function toJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const scale = Math.min(1, MAX_EDGE_PX / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);

    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))),
        "image/jpeg",
        0.82,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * iOSアプリの古いビルドにはカメラの用途説明が無く、写真の選択肢から「写真を撮る」を選ぶと
 * アプリが落ちる。対応したビルドだけ User-Agent に目印が入る（`ios/CarCare/AppConfig.swift`）。
 */
function canPickPhoto(): boolean {
  const userAgent = navigator.userAgent;
  return !userAgent.includes("CarCareIOS") || userAgent.includes("CarCareCamera");
}

const subscribeNothing = () => () => {};

type Status =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "done"; receiptTotal: number | null; totalCost: number | null }
  | { kind: "error"; message: string; retryable: boolean };

export function FuelReceiptInput({
  onRead,
}: {
  onRead: (reading: FuelReceiptReading) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const supported = useSyncExternalStore(subscribeNothing, canPickPhoto, () => false);

  useEffect(() => () => abortRef.current?.abort(), []);

  // 読み取りの数秒の間に手で直した欄を見落とさないよう、完了時点の onRead を呼ぶ
  const onReadRef = useRef(onRead);
  useEffect(() => {
    onReadRef.current = onRead;
  });

  if (!supported) {
    return null;
  }

  async function read(file: File) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    fileRef.current = file;
    setStatus({ kind: "reading" });

    let jpeg: Blob;
    try {
      jpeg = await toJpeg(file);
    } catch {
      if (controller.signal.aborted) return;
      setStatus({
        kind: "error",
        message: "この画像は開けませんでした。別の写真で試すか、手で入力してください。",
        retryable: false,
      });
      return;
    }

    try {
      const response = await fetch("/api/fuel/receipt", {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: jpeg,
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as {
        reading?: FuelReceiptReading;
        error?: string;
      } | null;

      if (controller.signal.aborted) return;

      if (!response.ok || !data?.reading) {
        setStatus({
          kind: "error",
          message: data?.error ?? "読み取りに失敗しました。もう一度試すか、手で入力してください。",
          retryable: response.status !== 422,
        });
        return;
      }

      onReadRef.current(data.reading);
      setStatus({
        kind: "done",
        receiptTotal: data.reading.receiptTotal,
        totalCost: data.reading.totalCost,
      });
    } catch {
      if (controller.signal.aborted) return;
      setStatus({
        kind: "error",
        message: "通信できませんでした。電波の良い場所でもう一度試すか、手で入力してください。",
        retryable: true,
      });
    }
  }

  const openPicker = () => inputRef.current?.click();
  const smallButton =
    "min-h-11 shrink-0 rounded-lg border bg-white px-3 text-xs font-medium transition active:scale-[0.97] dark:bg-slate-900";

  return (
    <div aria-live="polite">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 同じ写真を選び直しても onChange が来るようにする
          event.target.value = "";
          if (file) void read(file);
        }}
      />

      {status.kind === "idle" && (
        <div className="rounded-xl border border-dashed border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/30">
          <button
            type="button"
            onClick={openPicker}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white font-semibold text-amber-800 transition active:scale-[0.97] dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
          >
            <span aria-hidden="true">📷</span>
            レシートから入力
          </button>
          <p className="mt-2 text-center text-xs text-amber-800 dark:text-amber-200">
            写真を選ぶと、日付・量・金額・スタンドが入ります
          </p>
        </div>
      )}

      {status.kind === "reading" && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-amber-500 bg-amber-50 p-3 text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <span
            aria-hidden="true"
            className="h-5 w-5 shrink-0 animate-spin rounded-full border-[3px] border-amber-200 border-t-amber-600 motion-reduce:animate-none"
          />
          <div>
            <p className="text-sm font-semibold">レシートを読み取っています…</p>
            <p className="text-xs">数秒かかります</p>
          </div>
        </div>
      )}

      {status.kind === "done" && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">✓ レシートから入力しました</p>
            <p className="mt-0.5 text-xs">値を確かめて、距離を入れてください</p>
            {status.receiptTotal !== null && (
              <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-200">
                レシートの合計 {status.receiptTotal.toLocaleString("ja-JP")}
                {status.receiptTotal > (status.totalCost ?? 0)
                  ? "円には給油以外が含まれています。合計金額には燃料の分を入れました"
                  : "円は燃料の金額より少なくなっています（割引など）。合計金額には燃料の金額を入れたので、支払額と違う場合は直してください"}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={openPicker}
            className={`${smallButton} border-emerald-300 dark:border-emerald-800`}
          >
            読み直す
          </button>
        </div>
      )}

      {status.kind === "error" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          <p className="text-sm">{status.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {status.retryable && (
              <button
                type="button"
                onClick={() => fileRef.current && void read(fileRef.current)}
                className={`${smallButton} border-red-200 dark:border-red-900`}
              >
                もう一度試す
              </button>
            )}
            <button
              type="button"
              onClick={openPicker}
              className={`${smallButton} border-red-200 dark:border-red-900`}
            >
              別の写真を選ぶ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
