/**
 * 全テーブル（prisma/schema.prisma の model）を、秘書向けの目録へ出すか出さないかの宣言（#373）。
 *
 * 契約は guchi-apps/aide の `docs/app-data-contract.md`「テーブルごとの公開可否の宣言」節。
 * **テーブルを足した PR で、ここと目録（catalog.ts）を更新する。** 宣言が漏れると `npm test` が落ちる。
 * `expose` には、そのテーブルの値を（車両名や推定走行距離のような間接の形も含めて）返す情報名を並べる。
 */

export type TableExposure =
  | { expose: readonly string[] }
  | { hidden: string };

export const TABLE_EXPOSURE: Record<string, TableExposure> = {
  User: { hidden: "氏名・メールアドレスなどの本人情報" },
  Account: { hidden: "認証の資格情報" },
  Session: { hidden: "認証の資格情報" },
  VerificationToken: { hidden: "認証の資格情報" },
  Authenticator: { hidden: "認証の資格情報" },
  Vehicle: {
    expose: ["vehicles", "maintenance_logs", "maintenance_schedule", "fuel_logs"],
  },
  MaintenanceCategory: { expose: ["maintenance_logs", "maintenance_schedule"] },
  GasStationBrand: { hidden: "給油所の絞り込みの設定。行動範囲の推測につながる" },
  RegisteredGasStation: { hidden: "給油所の名前と位置。行動範囲が分かる" },
  MaintenanceLog: {
    expose: ["vehicles", "maintenance_logs", "maintenance_schedule"],
  },
  Tire: { hidden: "秘書向けの目録には未掲載（タイヤの走行距離を返す口は作っていない）" },
  OdometerReading: { expose: ["vehicles", "maintenance_schedule"] },
  FuelLog: { expose: ["vehicles", "maintenance_schedule", "fuel_logs"] },
  KakeiboSetting: { hidden: "家計簿連携の設定。生活情報ではない" },
  EtcUsage: { hidden: "ETC の利用区間と日付。行動範囲が分かる" },
  EtcSetting: { hidden: "ETC 明細の取り込み設定。生活情報ではない" },
  AiUsageLog: { hidden: "AI の使用量の記録。生活情報ではない（GET /api/ai-usage で返す）" },
};

/** 宣言とテーブル・目録の食い違いを列挙する。空配列なら一致している。 */
export function findExposureProblems(
  tables: readonly string[],
  exposure: Record<string, TableExposure>,
  sourceNames: readonly string[],
): string[] {
  const problems: string[] = [];
  const exposed = new Set<string>();

  for (const table of tables) {
    if (!Object.hasOwn(exposure, table)) {
      problems.push(`テーブル ${table} の公開可否が宣言されていません`);
    }
  }

  for (const [table, entry] of Object.entries(exposure)) {
    if (!tables.includes(table)) {
      problems.push(`宣言にある ${table} はスキーマに存在しません`);
    }
    if ("hidden" in entry) {
      if (!entry.hidden.trim()) problems.push(`${table} の出さない理由が空です`);
      continue;
    }
    if (entry.expose.length === 0) {
      problems.push(`${table} の出す情報名が空です`);
    }
    for (const source of entry.expose) {
      exposed.add(source);
      if (!sourceNames.includes(source)) {
        problems.push(`${table} の出す情報 ${source} は目録にありません`);
      }
    }
  }

  for (const source of sourceNames) {
    if (!exposed.has(source)) {
      problems.push(`目録の ${source} はどのテーブルからも出すと宣言されていません`);
    }
  }

  return problems;
}
