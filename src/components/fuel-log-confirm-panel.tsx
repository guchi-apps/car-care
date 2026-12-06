"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  getKakeiboSendStatusAction,
  sendFuelLogToKakeiboAction,
  type FuelLogRegisteredSummary,
} from "@/app/(app)/fuel/actions";
import type { KakeiboSendResult } from "@/lib/kakeibo/fuel-send";
import {
  formatCurrency,
  formatDistanceKmValue,
  formatFuelAmount,
  formatFuelEfficiency,
  formatPricePerLiter,
} from "@/lib/fuel-display";
import { formatDateJa } from "@/lib/vehicle-display";

type FuelLogConfirmPanelProps = {
  summary: FuelLogRegisteredSummary;
  kakeibo?: KakeiboSendResult;
  onRecordAnother?: () => void;
  /** モーダル内では「給油一覧へ」の代わりにモーダルを閉じる。 */
  onClose?: () => void;
};

/**
 * 家計簿への送信結果。連携していない・自動送信がオフのときは何も出さない
 * （使っていない人の画面に家計簿の話を出さないため）。
 *
 * 自動送信は応答を待たずに走るため（`fuel/actions.ts` の `scheduleKakeiboSend`）、
 * 保存直後は `queued` になる。その間は読み取り専用の確認を数秒おきに呼び、受け付けられたら
 * 自動で完了表示へ切り替える（送信はしない）。時間切れ後の「送信状況を確認」も同じ読み取り。
 * 再送は失敗時と時間切れ後（`after()` の自動送信が失敗して未受付のままになりうる）の
 * 「もう一度送信」。送信済みなら Asset Manager 側が重複として返すので二重登録にはならない。
 */
const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 90_000;

function KakeiboResultRow({
  fuelLogId,
  kakeibo,
}: {
  fuelLogId: string;
  kakeibo: KakeiboSendResult;
}) {
  const [result, setResult] = useState<KakeiboSendResult>(kakeibo);
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [checking, setChecking] = useState(false);
  const waiting = result.status === "queued" && !received && !timedOut;

  useEffect(() => {
    if (!waiting) return;

    let cancelled = false;
    const startedAt = Date.now();

    const timer = setInterval(async () => {
      try {
        const status = await getKakeiboSendStatusAction(fuelLogId);
        if (cancelled) return;
        if (status.received) {
          setReceived(true);
        } else if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
          setTimedOut(true);
        }
      } catch {
        if (!cancelled && Date.now() - startedAt >= POLL_TIMEOUT_MS) {
          setTimedOut(true);
        }
      }
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [waiting, fuelLogId]);

  async function handleCheck() {
    setChecking(true);
    try {
      const status = await getKakeiboSendStatusAction(fuelLogId);
      if (status.received) setReceived(true);
    } finally {
      setChecking(false);
    }
  }

  async function handleSend() {
    setSending(true);
    const state = await sendFuelLogToKakeiboAction(fuelLogId);
    setResult(
      state.kakeibo ?? {
        status: "failed",
        message: state.error ?? "家計簿へ送信できませんでした",
      },
    );
    setSending(false);
  }

  if (result.status === "unavailable" || result.status === "auto-off") {
    return null;
  }

  if (received && result.status === "queued") {
    return (
      <div
        role="status"
        className="mt-4 rounded-lg border border-lime-200 bg-lime-50 px-3 py-2.5 text-sm dark:border-lime-800 dark:bg-lime-950/40"
      >
        <p className="font-medium text-slate-900 dark:text-slate-100">
          ✓ アセットマネージャーへ送信しました
        </p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          家計簿への登録はアセットマネージャー側で進みます（内訳の確認が必要な場合があります）。
        </p>
      </div>
    );
  }

  if (result.status === "queued" && waiting) {
    return (
      <div
        role="status"
        className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800/60"
      >
        <p className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
          <span
            aria-hidden="true"
            className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-500 border-t-transparent motion-reduce:animate-none"
          />
          アセットマネージャーへ送信しています
        </p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          自動で更新されます。このまま閉じても送信は続きます。
        </p>
      </div>
    );
  }

  if (result.status === "sent" || result.status === "already") {
    return (
      <div className="mt-4 rounded-lg border border-lime-200 bg-lime-50 px-3 py-2.5 text-sm dark:border-lime-800 dark:bg-lime-950/40">
        <p className="font-medium text-slate-900 dark:text-slate-100">
          {result.status === "sent"
            ? "家計簿に登録しました"
            : "家計簿にはすでに送信済みです"}
        </p>
        {result.target && (
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {result.target}
          </p>
        )}
      </div>
    );
  }

  if (result.status === "queued" || result.status === "pending") {
    return (
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800/60">
        <p className="font-medium text-slate-900 dark:text-slate-100">
          {result.status === "queued"
            ? "送信に時間がかかっています"
            : "アセットマネージャーで確認待ちです"}
        </p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          {result.status === "queued"
            ? "まだ完了していません。もう少し待つか、状況を確認してください。"
            : "アセットマネージャーで内訳を確認すると登録されます。"}
          {result.message ? `（${result.message}）` : ""}
        </p>
        {result.status === "queued" && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking || sending}
              className="app-btn-secondary min-h-9 py-1.5 text-sm"
            >
              {checking ? "確認中..." : "送信状況を確認"}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || checking}
              className="app-btn-secondary min-h-9 py-1.5 text-sm"
            >
              {sending ? "送信中..." : "もう一度送信"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm dark:border-red-800 dark:bg-red-950/50">
      <p className="font-medium text-slate-900 dark:text-slate-100">
        アセットマネージャーへ送信できませんでした
      </p>
      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
        給油記録は保存されています。
        {result.message ? `（${result.message}）` : ""}
      </p>
      <button
        type="button"
        onClick={handleSend}
        disabled={sending}
        className="app-btn-secondary mt-2 min-h-9 py-1.5 text-sm"
      >
        {sending ? "送信中..." : "もう一度送信"}
      </button>
    </div>
  );
}

export function FuelLogConfirmPanel({
  summary,
  kakeibo,
  onRecordAnother,
  onClose,
}: FuelLogConfirmPanelProps) {
  const date = new Date(summary.date);

  return (
    <section className="app-card p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        給油記録を登録しました
      </h2>

      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-700">
          <dt className="shrink-0 text-slate-500">給油日</dt>
          <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
            {formatDateJa(date)}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-700">
          <dt className="shrink-0 text-slate-500">スタンド</dt>
          <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
            {summary.gasStationName}
          </dd>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          <div>
            <dt className="text-xs text-slate-500">距離</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {formatDistanceKmValue(summary.distanceKm)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">オドメーター</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {summary.odometer != null
                ? `${summary.odometer.toLocaleString("ja-JP")} km`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">給油量</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {formatFuelAmount(summary.fuelAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">単価</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {formatPricePerLiter(summary.pricePerLiter)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">合計</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {formatCurrency(summary.totalCost)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">満タン</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {summary.isFull ? "はい" : "いいえ"}
            </dd>
          </div>
          {summary.fuelEfficiency !== null && (
            <div className="col-span-2">
              <dt className="text-xs text-slate-500">燃費</dt>
              <dd className="font-medium text-emerald-700 dark:text-emerald-300">
                {formatFuelEfficiency(summary.fuelEfficiency)}
              </dd>
            </div>
          )}
        </div>
      </dl>

      {kakeibo && (
        <KakeiboResultRow fuelLogId={summary.fuelLogId} kakeibo={kakeibo} />
      )}

      <div className="mt-4 flex gap-2">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="app-btn-primary min-h-11 flex-1 text-center text-sm"
          >
            給油一覧へ
          </button>
        ) : (
          <Link href="/fuel" className="app-btn-primary min-h-11 flex-1 text-center text-sm">
            給油一覧へ
          </Link>
        )}
        {onRecordAnother && (
          <button
            type="button"
            onClick={onRecordAnother}
            className="app-btn-secondary min-h-11 flex-1 text-sm"
          >
            続けて記録
          </button>
        )}
      </div>
    </section>
  );
}
