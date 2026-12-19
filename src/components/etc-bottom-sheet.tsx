"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";

/** 止まる位置。つまみだけ・半分・ほぼ全面。 */
export type SheetSnap = "peek" | "half" | "full";

const PEEK_PX = 96;
/** 全面のときに上に残す高さ。地図の上部の欄（たたんだ状態）が見える分。 */
const FULL_TOP_GAP_PX = 120;

function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function snapHeight(snap: SheetSnap, viewport: number): number {
  if (snap === "peek") return PEEK_PX;
  if (snap === "half") return Math.round(viewport * 0.5);
  return Math.max(viewport - FULL_TOP_GAP_PX, PEEK_PX);
}

const ORDER: SheetSnap[] = ["peek", "half", "full"];

/**
 * 地図の下から出るハーフモーダル（#450）。依存を足さず、つまみを引く操作は pointer イベントで受ける。
 * 指を離したら一番近い止まる位置へ寄せる。つまみを押すだけなら次の段へ進む（全面の次はつまみだけ）。
 */
export function EtcBottomSheet({
  snap,
  onSnapChange,
  label,
  children,
}: {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  label: string;
  children: ReactNode;
}) {
  const viewport = useSyncExternalStore(
    subscribeResize,
    () => window.innerHeight,
    () => 800,
  );
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startHeight: number; moved: boolean } | null>(null);

  const height = dragHeight ?? snapHeight(snap, viewport);

  const finish = () => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    if (!state.moved) {
      onSnapChange(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
    } else if (dragHeight !== null) {
      const nearest = ORDER.reduce((best, item) =>
        Math.abs(snapHeight(item, viewport) - dragHeight) <
        Math.abs(snapHeight(best, viewport) - dragHeight)
          ? item
          : best,
      );
      onSnapChange(nearest);
    }
    setDragHeight(null);
  };

  return (
    <section
      aria-label={label}
      className="absolute inset-x-0 bottom-0 z-[1100] flex flex-col rounded-t-2xl border-t border-border bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.25)]"
      style={{
        height,
        transition: dragHeight === null ? "height 200ms ease-out" : "none",
      }}
    >
      <button
        type="button"
        aria-label={snap === "full" ? "結果を小さくする" : "結果を大きくする"}
        className="flex h-7 w-full shrink-0 touch-none cursor-grab items-center justify-center"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startY: event.clientY, startHeight: height, moved: false };
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state) return;
          const delta = state.startY - event.clientY;
          if (!state.moved && Math.abs(delta) < 6) return;
          state.moved = true;
          setDragHeight(
            Math.min(
              Math.max(state.startHeight + delta, PEEK_PX),
              snapHeight("full", viewport),
            ),
          );
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClick={(event) => {
          // キーボード操作（pointer を伴わない）でも段を進められるようにする
          if (event.detail === 0) onSnapChange(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
        }}
      >
        <span aria-hidden className="h-1.5 w-10 rounded-full bg-border" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </section>
  );
}
