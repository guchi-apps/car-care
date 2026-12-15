/** AIDE の応答と保存済みの明細を突き合わせ、追加・更新・削除する行を決める（#388）。DB には触らない。 */

import type { EtcSnapshot } from "./client";

export type StoredEtcUsage = {
  zaimMoneyId: string;
  /** `YYYY-MM-DD` */
  date: string;
  amount: number;
  section: string;
};

export type EtcChanges = {
  create: StoredEtcUsage[];
  update: StoredEtcUsage[];
  /** 消す明細の Zaim 明細id。 */
  remove: string[];
};

export function reconcileEtcUsages(
  snapshot: EtcSnapshot,
  existing: readonly StoredEtcUsage[],
): EtcChanges {
  const stored = new Map(existing.map((row) => [row.zaimMoneyId, row]));
  const received = new Map<string, StoredEtcUsage>();
  let unidentified = false;

  for (const entry of snapshot.entries) {
    // id が無い行は重複を防げないので保存しない。
    if (entry.id === null) {
      unidentified = true;
      continue;
    }
    const zaimMoneyId = String(entry.id);
    received.set(zaimMoneyId, {
      zaimMoneyId,
      date: entry.date,
      amount: entry.amount,
      section: entry.section,
    });
  }

  const create: StoredEtcUsage[] = [];
  const update: StoredEtcUsage[] = [];

  for (const row of received.values()) {
    const current = stored.get(row.zaimMoneyId);
    if (!current) {
      create.push(row);
    } else if (
      current.date !== row.date ||
      current.amount !== row.amount ||
      current.section !== row.section
    ) {
      update.push(row);
    }
  }

  // 削除は「AIDE が全日読めた月にあるのに応答から消えた」明細だけ。応答が信用できないとき
  // （未巡回・古い・0件・id の無い行がある）は何も消さない。0件は、口座名の変更などで
  // ETC 口座を見失った場合にも起きる。
  const trusted =
    !snapshot.empty && !snapshot.stale && !unidentified && received.size > 0;
  const covered = new Set(snapshot.months);
  const remove = trusted
    ? existing
        .filter(
          (row) =>
            !received.has(row.zaimMoneyId) &&
            covered.has(row.date.slice(0, 7).replace("-", "")),
        )
        .map((row) => row.zaimMoneyId)
    : [];

  return { create, update, remove };
}
