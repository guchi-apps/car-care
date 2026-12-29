import assert from "node:assert/strict";
import { test } from "node:test";

import { findPinStation, type KnownGasStation } from "@/lib/gas-stations";

const manual: KnownGasStation = {
  id: "a",
  osmId: null,
  registeredName: "テスト西店",
  brand: "架空石油",
  latitude: 35,
  longitude: 135,
};
const other: KnownGasStation = {
  ...manual,
  id: "b",
  registeredName: "架空石油 テスト東店",
  latitude: 36,
};
const known = [manual, other];

test("findPinStation は地図IDがある店舗なら、名前を直しても同じ店舗を返す", () => {
  assert.equal(findPinStation(manual, "1", "別の名前", known, []), manual);
});

test("findPinStation は地図IDが無い店舗を選んだ直後なら、その店舗を返す", () => {
  assert.equal(
    findPinStation(manual, null, "架空石油 テスト西店", known, []),
    manual,
  );
});

test("findPinStation は地図IDが無い店舗の名前を直したら、直した名前の店舗を返す", () => {
  assert.equal(
    findPinStation(manual, null, "架空石油 テスト東店", known, []),
    other,
  );
  assert.equal(
    findPinStation(manual, null, "架空石油 テスト南店", known, []),
    undefined,
  );
});
