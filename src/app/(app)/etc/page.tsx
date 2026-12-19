import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { AppPage } from "@/components/app-page";
import { EtcUsageView } from "@/components/etc-usage-view";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { buildEtcUsageSummary, listEtcUsagesForUser } from "@/lib/etc/usage";

/**
 * ETC の利用実績（#389）。許可されたアカウントだけ。車両では分けない。
 * 料金の検索は「高速道路の地図を開く」から全画面の地図（`/etc/map`）で行う（#450）。
 */
export default async function EtcPage() {
  const user = await getCurrentUser();

  if (!user || !(await isEtcAvailableFor(user.email))) {
    notFound();
  }

  const usages = await listEtcUsagesForUser(user.id);

  return (
    <main className="flex min-h-full flex-1 flex-col">
      <AppHeader title="ETC" />

      <AppPage>
        <div className="space-y-6">
          <Link
            href="/etc/map"
            className="flex items-center gap-3 rounded-2xl border border-accent bg-surface p-4 shadow-sm transition hover:bg-surface-muted"
          >
            <span
              aria-hidden
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-700 text-white"
            >
              <MapIcon />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">高速道路の地図を開く</span>
              <span className="block text-xs app-text-muted">
                ICを選んで料金・ルート・渋滞の予測を調べる
              </span>
            </span>
            <span aria-hidden className="text-muted">
              ›
            </span>
          </Link>

          {usages.length === 0 ? (
            <section className="app-card">
              <h2 className="app-section-title">ETCの利用明細はまだありません</h2>
              <p className="mt-1 text-sm app-text-muted">
                設定画面で取り込み先の車両を選ぶと、利用明細が自動で取り込まれます。
              </p>
            </section>
          ) : (
            <EtcUsageView summary={buildEtcUsageSummary(usages)} />
          )}
        </div>
      </AppPage>
    </main>
  );
}

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
      <path d="M9 4v14M15 6v14" />
    </svg>
  );
}
