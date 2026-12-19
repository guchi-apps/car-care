import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { AppPage } from "@/components/app-page";
import { EtcTabs } from "@/components/etc-tabs";
import { EtcUsageView } from "@/components/etc-usage-view";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { buildEtcUsageSummary, listEtcUsagesForUser } from "@/lib/etc/usage";
import { formatDateSlashJa } from "@/lib/vehicle-display";

/** ETC の利用実績（#389）と料金の検索（#430）。許可されたアカウントだけ。車両では分けない。 */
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
        <EtcTabs
          usages={usages.map((u) => ({
            date: formatDateSlashJa(u.date),
            amount: u.amount,
            section: u.section,
          }))}
          usage={
            usages.length === 0 ? (
              <section className="app-card">
                <h2 className="app-section-title">ETCの利用明細はまだありません</h2>
                <p className="mt-1 text-sm app-text-muted">
                  設定画面で取り込み先の車両を選ぶと、利用明細が自動で取り込まれます。
                </p>
              </section>
            ) : (
              <EtcUsageView summary={buildEtcUsageSummary(usages)} />
            )
          }
        />
      </AppPage>
    </main>
  );
}
