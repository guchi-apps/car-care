import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { AppPage } from "@/components/app-page";
import { EtcUsageView } from "@/components/etc-usage-view";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { buildEtcUsageSummary, listEtcUsagesForUser } from "@/lib/etc/usage";

/** ETC の利用額・よく使う区間・履歴（#389）。許可されたアカウントだけ。車両では分けない。 */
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
      </AppPage>
    </main>
  );
}
