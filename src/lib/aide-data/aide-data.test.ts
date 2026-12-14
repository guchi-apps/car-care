import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { readTargetEmail } from "@/lib/aide-data/auth";
import { SOURCES } from "@/lib/aide-data/catalog";
import { handleCatalog, handleQuery, type AideDataDeps } from "@/lib/aide-data/handlers";
import type { AideData } from "@/lib/aide-data/query";

const originalEmail = process.env.AIDE_DATA_USER_EMAIL;

beforeEach(() => {
  process.env.AIDE_DATA_USER_EMAIL = "owner@example.com";
});

afterEach(() => {
  if (originalEmail === undefined) delete process.env.AIDE_DATA_USER_EMAIL;
  else process.env.AIDE_DATA_USER_EMAIL = originalEmail;
});

// DB の行には、出してはいけない列も一緒に載ってくる。目録の項目だけが返ることを確かめるため混ぜる。
const data = {
  vehicles: [
    {
      id: "vehicle-id",
      userId: "user-id",
      name: "テスト号",
      manufacturer: "メーカー",
      modelName: "車種",
      modelCode: "CODE-1",
      licensePlate: "架空 000 あ 0000",
      fuelType: "REGULAR",
      inspectionExpiry: new Date("2027-05-01T00:00:00Z"),
      firstRegistrationDate: null,
      initialOdometer: 1000,
      isActive: true,
      fuelLogs: [
        {
          id: "fuel-id",
          date: new Date("2026-03-01T03:00:00Z"),
          distanceKm: 300,
          odometer: 12000,
          fuelAmount: 20,
          pricePerLiter: 170,
          totalCost: 3400,
          isFull: true,
          gasStationName: "架空給油所",
          assetManagerReceiptId: "receipt-id",
        },
      ],
      maintenanceLogs: [
        {
          id: "maintenance-id",
          vehicleId: "vehicle-id",
          categoryId: "category-id",
          categoryName: "オイル交換",
          date: new Date("2026-01-10T03:00:00Z"),
          odometer: 10000,
          cost: 5000,
          notes: null,
          createdAt: new Date("2026-01-10T03:00:00Z"),
          updatedAt: new Date("2026-01-10T03:00:00Z"),
        },
      ],
      odometerReadings: [],
    },
  ],
  categories: [
    {
      id: "category-id",
      userId: "user-id",
      name: "オイル交換",
      displayOrder: 0,
      intervalKm: 5000,
      intervalDays: 180,
    },
  ],
} as unknown as AideData;

const deps: AideDataDeps = {
  loadToken: async () => "test-token",
  loadData: async () => data,
};

function request(body?: unknown, token: string | null = "test-token"): Request {
  return new Request("http://car.example/api/aide-data", {
    method: body === undefined ? "GET" : "POST",
    headers: token === null ? {} : { Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("認証なし・違うトークンでは目録も取得も 401 で、データを読まない", async () => {
  const strict: AideDataDeps = {
    loadToken: deps.loadToken,
    loadData: async () => assert.fail("認証前にデータを読んだ"),
  };

  for (const token of [null, "wrong-token"]) {
    assert.equal((await handleCatalog(request(undefined, token), strict)).status, 401);
    const query = await handleQuery(request({ source: "vehicles" }, token), strict);
    assert.equal(query.status, 401);
  }
});

test("認証なしの呼び出しでは共有トークンを取りに行かない", async () => {
  const response = await handleCatalog(request(undefined, null), {
    loadToken: async () => assert.fail("トークンを取りに行った"),
  });

  assert.equal(response.status, 401);
});

test("トークンが取れないときは通さない", async () => {
  const response = await handleCatalog(request(), { loadToken: async () => null });

  assert.equal(response.status, 503);
});

test("目録は契約の形で返る", async () => {
  const response = await handleCatalog(request(), deps);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.version, 1);
  assert.deepEqual(
    body.sources.map((source: { name: string }) => source.name),
    ["vehicles", "maintenance_logs", "maintenance_schedule", "fuel_logs"],
  );
});

test("どの情報も、目録に挙げた項目だけが返る", async () => {
  for (const source of SOURCES) {
    const response = await handleQuery(request({ source: source.name }), deps);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.items.length, 1, source.name);
    assert.deepEqual(
      Object.keys(body.items[0]).sort(),
      source.fields.map((field) => field.name).sort(),
      source.name,
    );
  }
});

test("条件で絞れて、該当なしは空配列になる", async () => {
  const none = await handleQuery(
    request({ source: "fuel_logs", params: { from: "2026-04-01" } }),
    deps,
  );

  assert.equal(none.status, 200);
  assert.deepEqual(await none.json(), { items: [], hasMore: false });
});

test("目録に無い情報は 404、条件や件数の誤りは 400", async () => {
  const status = async (body: unknown) =>
    (await handleQuery(request(body), deps)).status;

  assert.equal(await status({ source: "users" }), 404);
  assert.equal(await status({ source: "vehicles", params: { plate: "x" } }), 400);
  assert.equal(await status({ source: "vehicles", params: { active: "yes" } }), 400);
  assert.equal(await status({ source: "vehicles", limit: 51 }), 400);
});

test("limit で切ったら hasMore を立てる", async () => {
  const two = { ...data, vehicles: [data.vehicles[0], data.vehicles[0]] };
  const response = await handleQuery(request({ source: "vehicles", limit: 1 }), {
    ...deps,
    loadData: async () => two,
  });
  const body = await response.json();

  assert.equal(body.items.length, 1);
  assert.equal(body.hasMore, true);
});

test("対象の利用者がちょうど1件でなければ何も返さない", async () => {
  assert.equal(readTargetEmail(""), null);
  assert.equal(readTargetEmail("a@example.com,b@example.com"), null);
  assert.equal(readTargetEmail(" A@example.com "), "a@example.com");

  process.env.AIDE_DATA_USER_EMAIL = "";
  const response = await handleQuery(request({ source: "vehicles" }), {
    ...deps,
    loadData: async () => assert.fail("対象が決まらないのにデータを読んだ"),
  });

  assert.equal(response.status, 503);
});
