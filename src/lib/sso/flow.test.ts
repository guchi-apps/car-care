import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  buildAuthorizeUrl,
  createPendingLogin,
  isSessionCutOff,
  parsePendingLogin,
  sessionStartedAt,
  shouldAutoStartSso,
  ssoPendingCookieName,
  stalePendingCookieNames,
} from "./flow";

test("認可URLは S256 の challenge を持ち、検証値は載せない", () => {
  const pending = createPendingLogin("/fuel?vehicle=a");
  const url = new URL(
    buildAuthorizeUrl({
      baseUrl: "https://hub.example",
      redirectUri: "https://app.example/auth/sso/callback",
      pending,
    }),
  );

  assert.equal(url.pathname, "/sso/authorize");
  assert.equal(url.searchParams.get("app"), "car-care");
  assert.equal(url.searchParams.get("state"), pending.state);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    url.searchParams.get("code_challenge"),
    createHash("sha256").update(pending.verifier).digest("base64url"),
  );
  assert.ok(!url.toString().includes(pending.verifier));
  assert.deepEqual(parsePendingLogin(JSON.stringify(pending)), pending);
});

test("壊れた保留 Cookie は受け付けない", () => {
  for (const value of [undefined, "", "x", "{}", '{"state":"a","next":"/"}']) {
    assert.equal(parsePendingLogin(value), null);
  }
});

test("自動の共通ログインは、ブラウザで画面を開くときだけ", () => {
  const base = {
    method: "GET",
    accept: "text/html,application/xhtml+xml",
    userAgent: "Mozilla/5.0",
    signedOut: false,
  };
  assert.equal(shouldAutoStartSso(base), true);
  assert.equal(shouldAutoStartSso({ ...base, method: "POST" }), false);
  assert.equal(shouldAutoStartSso({ ...base, accept: "*/*" }), false);
  assert.equal(shouldAutoStartSso({ ...base, signedOut: true }), false);
  assert.equal(
    shouldAutoStartSso({ ...base, userAgent: "Mozilla/5.0 CarCareIOS" }),
    false,
  );
});

test("全アプリからのログアウト以前に作ったセッションだけを破棄する", () => {
  const token = (payload: unknown) =>
    `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
  const startedAt = sessionStartedAt(
    token({ amr: [{ method: "otp", timestamp: 100 }] }),
  );

  assert.equal(startedAt, 100);
  assert.equal(isSessionCutOff(startedAt, null), false);
  assert.equal(isSessionCutOff(startedAt, 99), false);
  assert.equal(isSessionCutOff(startedAt, 100), true);
  // 作った時刻が読めないときは通さない
  assert.equal(isSessionCutOff(sessionStartedAt(token({})), 1), true);
  assert.equal(sessionStartedAt("broken"), null);
});

test("開始の Cookie は上限を超える分を古い順に消す", () => {
  const names = ["a", "b", "c", "d", "e", "f"].map(ssoPendingCookieName);
  assert.deepEqual(stalePendingCookieNames(["other", ...names]), names.slice(0, 2));
  assert.deepEqual(stalePendingCookieNames(names.slice(0, 4)), []);
});
