// The PLAN_LIMIT error reads as a clear, translated message wherever an API error is shown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { errorMessage } from "../src/lib/api-messages.ts";

test("PLAN_LIMIT says the company reached its employee limit, in both languages", () => {
  assert.match(errorMessage("PLAN_LIMIT", "Employee limit of your plan reached", "en", "x"), /employee limit.*contact support/i);
  assert.match(errorMessage("PLAN_LIMIT", "Employee limit of your plan reached", "fr", "x"), /limite d’employés.*support/);
});

test("other codes keep the server's detail, then the fallback", () => {
  assert.equal(errorMessage("PHONE_TAKEN", "Taken", "en", "fb"), "Taken");
  assert.equal(errorMessage("UNKNOWN", undefined, "fr", "fb"), "fb");
  assert.equal(errorMessage("UNKNOWN", "", "en", "fb"), "fb");
});
