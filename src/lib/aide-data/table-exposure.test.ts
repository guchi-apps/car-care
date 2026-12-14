import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { SOURCES } from "@/lib/aide-data/catalog";
import { findExposureProblems, TABLE_EXPOSURE } from "@/lib/aide-data/table-exposure";

function schemaModels(): string[] {
  const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");
  return [...schema.matchAll(/^\s*model\s+(\w+)\s*\{/gm)].map((match) => match[1]);
}

test("全テーブルの公開可否の宣言がスキーマと目録に一致する", () => {
  const tables = schemaModels();

  assert.ok(tables.length > 0, "schema.prisma から model を読み取れていません");
  assert.deepEqual(
    findExposureProblems(
      tables,
      TABLE_EXPOSURE,
      SOURCES.map((source) => source.name),
    ),
    [],
  );
});

test("宣言の食い違いを検出する", () => {
  const problems = findExposureProblems(
    ["Shown", "Undeclared", "Blank"],
    {
      Shown: { expose: ["known", "missing"] },
      Blank: { hidden: " " },
      Removed: { hidden: "理由" },
    },
    ["known", "orphan"],
  );

  assert.deepEqual(problems, [
    "テーブル Undeclared の公開可否が宣言されていません",
    "Shown の出す情報 missing は目録にありません",
    "Blank の出さない理由が空です",
    "宣言にある Removed はスキーマに存在しません",
    "目録の orphan はどのテーブルからも出すと宣言されていません",
  ]);
});
