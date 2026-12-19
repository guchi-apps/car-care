import { formatCurrency } from "@/lib/fuel-display";
import type { EtcUsageSummary } from "@/lib/etc/usage";
import { ETC_MONTHS_SHOWN, ETC_UNKNOWN_SECTION } from "@/lib/etc/usage";
import { formatDateSlashJa } from "@/lib/vehicle-display";

/** ETC の月ごとの利用額・よく使う区間・直近の履歴（#389）。全車両分をまとめて出す。 */
export function EtcUsageView({ summary }: { summary: EtcUsageSummary }) {
  const maxAmount = Math.max(...summary.monthly.map((m) => m.amount), 1);

  return (
    <div className="space-y-6">
      <section className="app-card">
        <p className="text-xs font-medium text-muted">今月の高速料金（全車両の合計）</p>
        <p className="mt-1 text-2xl font-bold text-foreground">
          {formatCurrency(summary.currentMonthAmount)}
        </p>
        <p className="mt-1 text-xs app-text-subtle">
          走行距離画面の高速料金は、選択中の車両に取り込んだ分だけです。
        </p>
      </section>

      <section className="app-card space-y-3" aria-labelledby="etc-monthly-title">
        <div>
          <h2 id="etc-monthly-title" className="app-section-title">
            月ごとの利用額
          </h2>
          <p className="mt-1 text-sm app-text-muted">直近{ETC_MONTHS_SHOWN}か月</p>
        </div>
        <ul className="flex h-36 items-end gap-1 sm:gap-1.5" aria-label="月ごとの利用額">
          {summary.monthly.map((m) => (
            <li
              key={m.monthKey}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              title={`${m.label} ${formatCurrency(m.amount)}`}
            >
              <span className="sr-only">
                {m.label} {formatCurrency(m.amount)}
              </span>
              <span
                aria-hidden
                className="w-full rounded-t bg-accent"
                style={{ height: `${Math.max((m.amount / maxAmount) * 85, m.amount > 0 ? 3 : 1)}%` }}
              />
              <span aria-hidden className="mt-1 whitespace-nowrap text-[10px] text-muted">
                {Number(m.monthKey.split("-")[1])}月
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs app-text-subtle">
          最大 {formatCurrency(maxAmount === 1 ? 0 : maxAmount)}
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="app-card" aria-labelledby="etc-sections-title">
          <h2 id="etc-sections-title" className="app-section-title">
            よく使う区間
          </h2>
          <p className="mt-1 mb-3 text-sm app-text-muted">
            取り込み済みの全期間の、回数・合計額の上位
          </p>
          <ul className="divide-y divide-border text-sm">
            {summary.topSections.map((s) => (
              <li key={s.section} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1 break-words">{s.section}</span>
                <span className="shrink-0 text-muted">{s.count}回</span>
                <span className="w-20 shrink-0 text-right">{formatCurrency(s.total)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="app-card" aria-labelledby="etc-recent-title">
          <h2 id="etc-recent-title" className="app-section-title">
            直近の利用履歴
          </h2>
          <p className="mt-1 mb-3 text-sm app-text-muted">新しい順に{summary.recent.length}件</p>
          <ul className="divide-y divide-border text-sm">
            {summary.recent.map((u, i) => (
              <li key={i} className="flex items-baseline gap-3 py-2">
                <span className="shrink-0 text-muted">{formatDateSlashJa(u.date)}</span>
                <span className="min-w-0 flex-1 break-words">
                  {u.section.trim() || ETC_UNKNOWN_SECTION}
                </span>
                <span className="w-20 shrink-0 text-right">{formatCurrency(u.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
