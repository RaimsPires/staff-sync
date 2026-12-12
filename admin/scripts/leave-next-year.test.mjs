// Checks for src/lib/leave-next-year.ts: the "next year" line appears only when next year has pending or approved leave.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextYearParts } from "../src/lib/leave-next-year.ts";

test("pending leave booked next year is shown with the days left", () => {
  assert.deepEqual(nextYearParts({ used: 0, pending: 1, remaining: 19 }), [["pending", 1], ["left", 19]]);
});

test("approved leave booked next year is shown", () => {
  assert.deepEqual(nextYearParts({ used: 2, pending: 0.5, remaining: 17.5 }), [["pending", 0.5], ["approved", 2], ["left", 17.5]]);
});

test("nothing when next year has nothing pending or approved, or is not loaded", () => {
  assert.equal(nextYearParts({ used: 0, pending: 0, remaining: 20 }), null);
  assert.equal(nextYearParts(undefined), null);
});
