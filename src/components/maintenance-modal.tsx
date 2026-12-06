"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef } from "react";

const MaintenanceModalCloseContext = createContext<(() => void) | null>(null);

/** モーダルの中にいるときだけ、閉じる関数を返す（全画面ページでは null）。 */
export function useMaintenanceModalClose() {
  return useContext(MaintenanceModalCloseContext);
}

/**
 * メンテナンス入力を整備履歴の上に重ねて出すモーダル（#350）。
 * Intercepting Routes から描画され、閉じると履歴を戻して一覧へ戻る。
 */
export function MaintenanceModal({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  // close() を通すと onClose（Esc・背景タップ・閉じるボタン共通）が走る。
  function close() {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="メンテナンスを記録"
      onClose={() => {
        router.back();
        // 登録した直後の一覧を最新にする。
        router.refresh();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-surface p-0 text-foreground backdrop:bg-slate-900/50 sm:my-auto sm:max-w-lg sm:rounded-2xl"
    >
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="app-section-title">メンテナンスを記録</h2>
          <button
            type="button"
            onClick={close}
            aria-label="閉じる"
            className="app-btn-secondary"
          >
            ✕
          </button>
        </div>
        <MaintenanceModalCloseContext.Provider value={close}>
          <div className="mt-4">{children}</div>
        </MaintenanceModalCloseContext.Provider>
      </div>
    </dialog>
  );
}
