// Checks for src/lib/password.ts: the minimum matches the API (10 characters).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPasswordAcceptable, PASSWORD_MIN } from "../src/lib/password.ts";

test("the minimum is the API's 10 characters", () => {
  assert.equal(PASSWORD_MIN, 10);
  assert.equal(isPasswordAcceptable("Abcdefg12"), false);
  assert.equal(isPasswordAcceptable("Abcdefgh12"), true);
});
