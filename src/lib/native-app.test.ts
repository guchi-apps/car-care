import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { NATIVE_AUTH_REDIRECT_URL, oauthRedirectTo } from "./native-app";

test("Webからのログインは /auth/callback へ戻り先を付けて返す", () => {
  assert.equal(
    oauthRedirectTo({ origin: "https://car.example.com", next: "/fuel?a=1", native: false }),
    "https://car.example.com/auth/callback?next=%2Ffuel%3Fa%3D1",
  );
});

test("iOSアプリからのログインはクエリ無しのアプリの戻り先を返す", () => {
  assert.equal(
    oauthRedirectTo({ origin: "https://car.example.com", next: "/fuel", native: true }),
    NATIVE_AUTH_REDIRECT_URL,
  );
});

test("アプリ側の戻り先がWeb側と一致する", () => {
  const swift = readFileSync("ios/CarCare/AppConfig.swift", "utf8");
  assert.ok(swift.includes(`static let authCallbackURL = "${NATIVE_AUTH_REDIRECT_URL}"`));
});
