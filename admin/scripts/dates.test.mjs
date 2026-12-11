// Checks for src/lib/dates.ts. Run with `yarn test` (node --experimental-strip-types --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysIso, daysBetween, HISTORY_DAYS, isoOfInstant, labelOfIso, todayIso } from "../src/lib/dates.ts";

test("addDaysIso crosses month ends and leap days", () => {
  assert.equal(addDaysIso("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysIso("2028-03-01", -1), "2028-02-29");
  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysIso("2026-12-11", -(HISTORY_DAYS - 1)), "2026-11-11");
});

test("todayIso uses the site's zone, not the browser's", () => {
  assert.equal(todayIso("Pacific/Kiritimati", new Date("2026-12-31T12:00:00Z")), "2027-01-01");
  assert.equal(todayIso("Pacific/Pago_Pago", new Date("2027-01-01T05:00:00Z")), "2026-12-31");
});

test("isoOfInstant gives the local date of an instant", () => {
  assert.equal(isoOfInstant("2026-12-11T23:30:00Z", "Europe/Paris"), "2026-12-12");
  assert.equal(isoOfInstant(new Date("2026-12-11T23:30:00Z"), "UTC"), "2026-12-11");
});

test("daysBetween counts b - a in calendar days", () => {
  assert.equal(daysBetween("2026-11-30", "2026-12-01"), 1);
  assert.equal(daysBetween("2026-12-01", "2026-11-30"), -1);
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
});

test("labelOfIso formats the calendar date whatever the zone", () => {
  assert.equal(labelOfIso("2026-12-11", "en-GB", { day: "numeric", month: "short", year: "numeric" }), "11 Dec 2026");
  assert.equal(HISTORY_DAYS, 31);
});
