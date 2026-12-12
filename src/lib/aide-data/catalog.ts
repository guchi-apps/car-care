/**
 * 秘書（AIDE の汎用読み取り道具）へ出す情報の目録（#368）。
 *
 * 契約の正本は guchi-apps/aide の `docs/app-data-contract.md`。**外へ出す情報はここに書いた項目だけ**で、
 * 取得の応答は query.ts がこの項目に合わせて組み立てる（aide-data.test.ts がキーの一致を固定する）。
 * ID・メールアドレス・ナンバープレート・型式・給油所の名前と位置・家計簿連携の情報は出さない。
 */

export type ParamType = "string" | "boolean" | "date";

export type CatalogParam = {
  name: string;
  type: ParamType;
  description: string;
};

export type CatalogSource = {
  name: string;
  description: string;
  params: CatalogParam[];
  fields: { name: string; description: string }[];
};

const vehicleParam: CatalogParam = {
  name: "vehicle",
  type: "string",
  description: "車両名の一部。指定しなければすべての車両",
};

const periodParams: CatalogParam[] = [
  { name: "from", type: "date", description: "この日以降（YYYY-MM-DD）" },
  { name: "to", type: "date", description: "この日以前（YYYY-MM-DD）" },
];

export const SOURCES = [
  {
    name: "vehicles",
    description:
      "登録している車両。車検の期限や現在の走行距離を確かめるときに使う。使用中の車両が先",
    params: [
      {
        name: "active",
        type: "boolean",
        description: "true なら使用中の車両だけ、false なら使用していない車両だけ",
      },
    ],
    fields: [
      { name: "name", description: "車両名" },
      { name: "manufacturer", description: "メーカー" },
      { name: "modelName", description: "車種名" },
      { name: "fuelType", description: "燃料の種類" },
      { name: "inspectionExpiry", description: "車検の期限（YYYY-MM-DD）" },
      { name: "firstRegistrationDate", description: "初度登録の日（YYYY-MM-DD）" },
      { name: "odometerKm", description: "記録から推定した現在の走行距離（km）" },
      { name: "active", description: "使用中なら true" },
    ],
  },
  {
    name: "maintenance_logs",
    description:
      "整備の記録（オイル交換・タイヤ交換・車検・洗車など）。いつ何をしたか、いくらかかったかを調べるときに使う。新しい順",
    params: [
      vehicleParam,
      { name: "category", type: "string", description: "整備の分類名の一部" },
      ...periodParams,
    ],
    fields: [
      { name: "date", description: "整備した日（YYYY-MM-DD）" },
      { name: "vehicle", description: "車両名" },
      { name: "category", description: "整備の分類" },
      { name: "odometerKm", description: "整備した時の走行距離（km）" },
      { name: "costYen", description: "費用（円）" },
      { name: "notes", description: "メモ" },
    ],
  },
  {
    name: "maintenance_schedule",
    description:
      "間隔を設定した整備の、次回までの残り。次に整備が必要な時期を聞かれたときに使う。超過しているものが先。使用中の車両が対象",
    params: [vehicleParam],
    fields: [
      { name: "vehicle", description: "車両名" },
      { name: "category", description: "整備の分類" },
      { name: "intervalKm", description: "整備の間隔（km）" },
      { name: "intervalDays", description: "整備の間隔（日）" },
      { name: "lastDate", description: "前回の整備日（YYYY-MM-DD）。記録が無ければ null" },
      { name: "lastOdometerKm", description: "前回の整備時の走行距離（km）" },
      { name: "remainingKm", description: "次回までの残り距離（km）。負なら超過" },
      { name: "remainingDays", description: "次回までの残り日数。負なら超過" },
      { name: "overdue", description: "距離か日数のどちらかを超過していれば true" },
    ],
  },
  {
    name: "fuel_logs",
    description: "給油の記録。給油した日・量・単価・金額を調べるときに使う。新しい順",
    params: [vehicleParam, ...periodParams],
    fields: [
      { name: "date", description: "給油した日（YYYY-MM-DD）" },
      { name: "vehicle", description: "車両名" },
      { name: "distanceKm", description: "前回の給油からの走行距離（km）" },
      { name: "odometerKm", description: "給油した時の走行距離（km）。記録が無ければ null" },
      { name: "fuelAmountL", description: "給油量（L）" },
      { name: "pricePerLiterYen", description: "1Lあたりの単価（円）" },
      { name: "totalCostYen", description: "金額（円）" },
      { name: "full", description: "満タン給油なら true" },
    ],
  },
] as const satisfies readonly CatalogSource[];

export type SourceName = (typeof SOURCES)[number]["name"];

export const CATALOG = { version: 1 as const, sources: SOURCES };
