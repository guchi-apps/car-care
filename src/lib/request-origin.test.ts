import assert from "node:assert/strict";
import { test } from "node:test";

import { safeNextPath } from "./request-origin";

test("同じサイト内のパスはそのまま返す", () => {
  for (const value of ["/", "/vehicles?from=e2e", "/fuel?q=a\\b#x"]) {
    assert.equal(safeNextPath(value), value);
  }
});

test("別ホストと解釈される値は通さない", () => {
  for (const value of [
    null,
    "",
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/\t/example.com",
    "/\n\\example.com",
  ]) {
    assert.equal(safeNextPath(value), "/");
  }
});
