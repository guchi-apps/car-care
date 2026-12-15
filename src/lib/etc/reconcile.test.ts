import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseEtcSnapshot, type EtcSnapshot } from "./client";
import { reconcileEtcUsages, type StoredEtcUsage } from "./reconcile";

const entry = (id: number | null, date = "2030-04-10", amount = 500) => ({
  id,
  date,
  amount,
  section: "入口A→出口B",
});

const stored = (id: string, date = "2030-04-10", amount = 500): StoredEtcUsage => ({
  zaimMoneyId: id,
  date,
  amount,
  section: "入口A→出口B",
});

const snapshot = (overrides: Partial<EtcSnapshot> = {}): EtcSnapshot => ({
  empty: false,
  stale: false,
  months: ["203004"],
  entries: [entry(1)],
  ...overrides,
});

describe("reconcileEtcUsages", () => {
  it("同じ明細を取り込み直しても何も変わらない", () => {
    assert.deepEqual(reconcileEtcUsages(snapshot(), [stored("1")]), {
      create: [],
      update: [],
      remove: [],
    });
  });

  it("新しい明細は追加し、内容が変わった明細は更新する", () => {
    const changes = reconcileEtcUsages(
      snapshot({ entries: [entry(1, "2030-04-10", 350), entry(2)] }),
      [stored("1")],
    );
    assert.deepEqual(changes.create.map((row) => row.zaimMoneyId), ["2"]);
    assert.deepEqual(changes.update.map((row) => row.amount), [350]);
  });

  it("読めた月で応答から消えた明細だけを消す", () => {
    const changes = reconcileEtcUsages(snapshot(), [
      stored("1"),
      stored("8", "2030-04-02"),
      stored("9", "2030-02-02"),
    ]);
    assert.deepEqual(changes.remove, ["8"]);
  });

  it("応答が信用できないときは消さない", () => {
    const existing = [stored("8")];
    for (const overrides of [
      { empty: true },
      { stale: true },
      { entries: [] },
      { entries: [entry(1), entry(null)] },
      { months: [] },
    ]) {
      assert.deepEqual(reconcileEtcUsages(snapshot(overrides), existing).remove, []);
    }
  });
});

describe("parseEtcSnapshot", () => {
  it("想定と違う形は例外にする", () => {
    assert.throws(() => parseEtcSnapshot({}));
    assert.throws(() => parseEtcSnapshot({ entries: [{ id: 1, date: "4/10", amount: 1 }] }));
  });

  it("empty・stale が無ければ信用しない側に倒す", () => {
    const parsed = parseEtcSnapshot({ entries: [] });
    assert.equal(parsed.empty, true);
    assert.equal(parsed.stale, true);
  });
});
