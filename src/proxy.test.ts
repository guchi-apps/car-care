import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "./proxy";

/**
 * proxy.ts の matcher（本番でそのまま使われる設定）を実際の正規表現として読み込み、
 * 各パスが proxy（認証ミドルウェア）を経由するかどうかを判定する。
 */
function proxyAppliesTo(pathname: string): boolean {
  const [pattern] = config.matcher;
  return new RegExp(`^${pattern}$`).test(pathname);
}

test("動的ルートが静的アセットと同じ拡張子で終わっても proxy を経由する（GHSA-5hpm-2r4j-vpf6）", () => {
  for (const pathname of [
    "/vehicles/x.png",
    "/vehicles/v-victim.png",
    "/vehicles/x.svg",
    "/vehicles/x.webp",
    "/vehicles/x.jpg",
    "/fuel/x.png",
  ]) {
    assert.ok(proxyAppliesTo(pathname), `${pathname} は proxy を経由するべき`);
  }
});

test("実在する静的アセットは proxy を経由しない（除外がそのまま効くことの確認）", () => {
  for (const pathname of [
    "/_next/static/chunk.js",
    "/_next/image",
    "/favicon.ico",
    "/manifest.json",
    "/sw.js",
    "/icons/icon-192.png",
    "/icons/icon-maskable.svg",
    "/file.svg",
    "/globe.svg",
    "/next.svg",
    "/vercel.svg",
    "/window.svg",
  ]) {
    assert.ok(!proxyAppliesTo(pathname), `${pathname} は proxy を経由しないはず`);
  }
});

test("通常のページ・API はこれまでどおり proxy を経由する", () => {
  for (const pathname of ["/", "/vehicles", "/vehicles/abc123", "/api/gas-stations", "/login"]) {
    assert.ok(proxyAppliesTo(pathname), `${pathname} は proxy を経由するべき`);
  }
});
