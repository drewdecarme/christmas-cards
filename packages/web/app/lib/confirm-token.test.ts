import assert from "node:assert/strict";
import { test } from "node:test";

import { newConfirmToken } from "./confirm-token.ts";

test("confirm tokens are 32 URL-safe characters", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(newConfirmToken(), /^[A-Za-z0-9_-]{32}$/);
  }
});

test("confirm tokens don't repeat", () => {
  const tokens = new Set(Array.from({ length: 1000 }, newConfirmToken));
  assert.equal(tokens.size, 1000);
});
