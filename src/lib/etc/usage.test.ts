import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildEtcUsageSummary, ETC_UNKNOWN_SECTION, type EtcUsageRow } from "./usage";

const row = (date: string, amount: number, section = "入口A→出口B"): EtcUsageRow => ({
  date: new Date(`${date}T00:00:00Z`),
  amount,
  section,
});

const today = new Date("2030-04-15T03:00:00Z");

describe("buildEtcUsageSummary", () => {
  it("直近12か月を古い順に並べ、利用の無い月は0にする", () => {
    const summary = buildEtcUsageSummary(
      [row("2030-04-10", 500), row("2030-04-12", 300), row("2029-06-01", 700)],
      today,
    );

    assert.equal(summary.monthly.length, 12);
    assert.equal(summary.monthly[0].monthKey, "2029-05");
    assert.equal(summary.monthly[11].monthKey, "2030-04");
    assert.equal(summary.monthly[11].amount, 800);
    assert.equal(summary.monthly[1].amount, 700);
    assert.equal(summary.monthly[5].amount, 0);
    assert.equal(summary.currentMonthAmount, 800);
  });

  it("12か月より前の明細は月別に出ないが、区間の集計と件数には入る", () => {
    const summary = buildEtcUsageSummary([row("2028-01-05", 1000)], today);

    assert.ok(summary.monthly.every((m) => m.amount === 0));
    assert.equal(summary.topSections[0].count, 1);
    assert.equal(summary.totalCount, 1);
  });

  it("区間は回数、同数なら合計額の順で上位5件にし、空の区間はまとめる", () => {
    const usages = [
      row("2030-04-01", 100, "A→B"),
      row("2030-04-02", 100, "A→B"),
      row("2030-04-03", 900, "C→D"),
      row("2030-04-04", 900, "C→D"),
      row("2030-04-05", 50, ""),
      row("2030-04-06", 50, "  "),
      row("2030-04-07", 10, "E→F"),
      row("2030-04-08", 10, "G→H"),
      row("2030-04-09", 10, "I→J"),
    ];
    const { topSections } = buildEtcUsageSummary(usages, today);

    assert.equal(topSections.length, 5);
    assert.deepEqual(
      topSections.slice(0, 3).map((s) => [s.section, s.count, s.total]),
      [
        ["C→D", 2, 1800],
        ["A→B", 2, 200],
        [ETC_UNKNOWN_SECTION, 2, 100],
      ],
    );
  });

  it("直近の履歴は新しい順で20件まで", () => {
    const usages = Array.from({ length: 25 }, (_, i) =>
      row(`2030-03-${String(i + 1).padStart(2, "0")}`, 100),
    );
    const { recent } = buildEtcUsageSummary(usages, today);

    assert.equal(recent.length, 20);
    assert.equal(recent[0].date.toISOString().slice(0, 10), "2030-03-25");
  });

  it("明細が無くても壊れない", () => {
    const summary = buildEtcUsageSummary([], today);

    assert.equal(summary.totalCount, 0);
    assert.equal(summary.topSections.length, 0);
    assert.equal(summary.currentMonthAmount, 0);
  });
});
