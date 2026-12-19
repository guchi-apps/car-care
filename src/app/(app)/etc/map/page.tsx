import { notFound } from "next/navigation";

import { EtcFareSearch } from "@/components/etc-fare-search";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { listEtcUsagesForUser } from "@/lib/etc/usage";
import { formatDateSlashJa } from "@/lib/vehicle-display";

/**
 * 高速道路の全画面の地図と料金の検索（#430・#450）。許可されたアカウントだけ。
 * 共通の枠（サイドバー・下部メニュー）は `AppShell` がこのパスでは出さない。
 */
export default async function EtcMapPage() {
  const user = await getCurrentUser();

  if (!user || !(await isEtcAvailableFor(user.email))) {
    notFound();
  }

  // 検索した区間の「この区間の実績」に使う
  const usages = await listEtcUsagesForUser(user.id);

  return (
    <main>
      <EtcFareSearch
        usages={usages.map((u) => ({
          date: formatDateSlashJa(u.date),
          amount: u.amount,
          section: u.section,
        }))}
      />
    </main>
  );
}
