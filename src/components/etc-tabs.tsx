"use client";

import { useState, type ReactNode } from "react";

import { EtcFareSearch, type EtcFareUsage } from "@/components/etc-fare-search";

const TABS = [
  { id: "usage", label: "利用実績" },
  { id: "fare", label: "料金を調べる" },
] as const;

/** ETC 画面の「利用実績」と「料金を調べる」の切り替え（#430）。 */
export function EtcTabs({ usage, usages }: { usage: ReactNode; usages: EtcFareUsage[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("usage");

  return (
    <div className="space-y-4">
      <div className="flex max-w-md gap-1 rounded-xl border border-border bg-surface-muted p-1">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 rounded-lg py-2 text-sm ${tab === id ? "bg-surface font-semibold shadow-sm" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "usage" ? usage : <EtcFareSearch usages={usages} />}
    </div>
  );
}
