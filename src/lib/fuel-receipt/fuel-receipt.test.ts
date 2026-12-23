import assert from "node:assert/strict";
import { test } from "node:test";

import { FuelReceiptError, normalizeReading, parseResponse } from "./analyze";
import { resolveReceiptStation } from "./match";

const raw = {
  isFuelReceipt: true,
  date: "2026-03-04",
  fuelLiters: 32.5,
  pricePerLiter: 168,
  fuelAmountYen: 5460,
  totalYen: 5460,
  brand: "ENEOS",
  storeName: "サンプル中央店",
};

test("読み取った値をフォームの入力値へ正規化する", () => {
  assert.deepEqual(normalizeReading(raw), {
    date: "2026-03-04",
    fuelAmount: 32.5,
    pricePerLiter: 168,
    totalCost: 5460,
    receiptTotal: null,
    brand: "ENEOS",
    storeName: "サンプル中央店",
  });
});

test("単価は整数へ丸める", () => {
  assert.equal(normalizeReading({ ...raw, pricePerLiter: 164.5 }).pricePerLiter, 165);
});

test("給油以外の明細があるときは、合計ではなく燃料の明細額を入れる", () => {
  const reading = normalizeReading({ ...raw, totalYen: 6960 });
  assert.equal(reading.totalCost, 5460);
  assert.equal(reading.receiptTotal, 6960);
});

test("燃料の明細額が読めなければ合計を使う", () => {
  const reading = normalizeReading({ ...raw, fuelAmountYen: null });
  assert.equal(reading.totalCost, 5460);
  assert.equal(reading.receiptTotal, null);
});

test("範囲外の値と実在しない日付は読めなかった扱いにする", () => {
  const reading = normalizeReading({
    ...raw,
    date: "2026-02-31",
    fuelLiters: -1,
    pricePerLiter: 5000,
  });
  assert.equal(reading.date, null);
  assert.equal(reading.fuelAmount, null);
  assert.equal(reading.pricePerLiter, null);
});

test("給油レシートでない・何も読めない画像は unreadable", () => {
  const unreadable = (error: unknown) =>
    error instanceof FuelReceiptError && error.kind === "unreadable";
  assert.throws(() => normalizeReading({ ...raw, isFuelReceipt: false }), unreadable);
  assert.throws(() => normalizeReading({ isFuelReceipt: true }), unreadable);
});

test("拒否は unreadable、JSONでない応答と打ち切りは failed", () => {
  const kind = (expected: string) => (error: unknown) =>
    error instanceof FuelReceiptError && error.kind === expected;
  assert.throws(() => parseResponse({ stop_reason: "refusal" }), kind("unreadable"));
  assert.throws(() => parseResponse({ stop_reason: "max_tokens" }), kind("failed"));
  // 中身が読める JSON でも使わない
  assert.throws(
    () =>
      parseResponse({
        stop_reason: "schema_enforcement_failed",
        content: [{ type: "text", text: JSON.stringify(raw) }],
      }),
    kind("failed"),
  );
  assert.throws(
    () => parseResponse({ content: [{ type: "text", text: "nope" }] }),
    kind("failed"),
  );
});

test("thinking ブロックが混じっていても text から取り出す", () => {
  const reading = parseResponse({
    content: [{ type: "thinking" }, { type: "text", text: JSON.stringify(raw) }],
  });
  assert.equal(reading.fuelAmount, 32.5);
});

const brands = [
  { id: "1", name: "ENEOS", matchKeywords: "eneos,エネオス", displayOrder: 0 },
  { id: "2", name: "出光", matchKeywords: "出光,idemitsu", displayOrder: 1 },
  { id: "3", name: "その他", matchKeywords: "", displayOrder: 2 },
];
const central = {
  osmId: "100",
  registeredName: "ENEOS サンプル中央店",
  brand: "ENEOS",
};

test("登録済みの店舗に一致すれば、その店舗を選ぶ（OSM IDごと）", () => {
  assert.deepEqual(
    resolveReceiptStation({ brand: "エネオス", storeName: "サンプル 中央店" }, brands, [central]),
    { kind: "registered", station: central },
  );
});

test("一致しない店舗は、選択を伴わない手入力として返す", () => {
  assert.deepEqual(
    resolveReceiptStation({ brand: "ENEOS", storeName: "サンプル駅前店" }, brands, [central]),
    {
      kind: "manual",
      brand: { select: "ENEOS", custom: "" },
      storeName: "サンプル駅前店",
    },
  );
});

test("店舗名が同じでも系列が違えば選ばない", () => {
  const result = resolveReceiptStation(
    { brand: "出光", storeName: "サンプル中央店" },
    brands,
    [central],
  );
  assert.equal(result?.kind, "manual");
});

test("一覧に無い系列は「その他」にブランド名を入れる", () => {
  assert.deepEqual(
    resolveReceiptStation({ brand: "架空石油", storeName: null }, brands, [central]),
    {
      kind: "manual",
      brand: { select: "その他", custom: "架空石油" },
      storeName: null,
    },
  );
});

test("店舗名しか読めなければブランドは null、両方読めなければ触らない", () => {
  assert.deepEqual(
    resolveReceiptStation({ brand: null, storeName: "サンプル港店" }, brands, [central]),
    { kind: "manual", brand: null, storeName: "サンプル港店" },
  );
  assert.equal(resolveReceiptStation({ brand: null, storeName: null }, brands, [central]), null);
});

test("一覧に無い系列が読めたら、同じ店舗名の別系列は選ばない", () => {
  const read = { brand: "架空石油", storeName: "サンプル中央店" };
  assert.equal(resolveReceiptStation(read, brands, [central])?.kind, "manual");

  const custom = {
    osmId: "200",
    registeredName: "架空石油 サンプル中央店",
    brand: "架空石油",
  };
  assert.deepEqual(resolveReceiptStation(read, brands, [central, custom]), {
    kind: "registered",
    station: custom,
  });
});
