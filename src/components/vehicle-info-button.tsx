"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { AppIcon } from "@/components/app-icon";

export type VehicleInfo = {
  name: string;
  subtitle: string | null;
  details: { label: string; value: string }[];
};

/** 右上に浮く車アイコン。押すと使用中の車両の情報パネルを開く（#332）。 */
export function VehicleInfoButton({ vehicle }: { vehicle: VehicleInfo | null }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="app-vehicle-button">
      <button
        type="button"
        aria-label="車両情報"
        aria-expanded={open}
        aria-controls={panelId}
        className="app-btn-icon app-glass h-12 w-12 rounded-full text-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <AppIcon name="car" />
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="使用中の車両"
          className="app-card absolute right-0 top-14 w-72 max-w-[calc(100vw-2rem)] space-y-3 shadow-lg"
        >
          {vehicle ? (
            <>
              <div className="min-w-0">
                <p className="text-xs app-text-subtle">使用中の車両</p>
                <p className="truncate text-base font-bold text-foreground">
                  {vehicle.name}
                </p>
                {vehicle.subtitle && (
                  <p className="truncate text-sm text-muted">{vehicle.subtitle}</p>
                )}
              </div>
              {vehicle.details.length > 0 && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  {vehicle.details.map((item) => (
                    <div key={item.label} className="contents">
                      <dt className="text-muted">{item.label}</dt>
                      <dd className="text-foreground">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">車両が登録されていません。</p>
          )}
          <Link
            href="/vehicles"
            className="app-btn-secondary flex w-full justify-center py-2"
            onClick={() => setOpen(false)}
          >
            車両管理へ
          </Link>
        </div>
      )}
    </div>
  );
}
