// Checks for src/lib/dates.ts. Run with `yarn test` (node --experimental-strip-types --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysIso, daysBetween, HISTORY_DAYS, historySpan, historyWindow, isoOfInstant, labelOfIso, dayRolled, todayIso, zoneDays } from "../src/lib/dates.ts";

test("historyWindow is the 30 days before today", () => {
  assert.deepEqual(historyWindow("2026-12-11"), ["2026-11-11", "2026-12-10"]);
  assert.deepEqual(historyWindow("2026-03-01"), ["2026-01-30", "2026-02-28"]);
});

test("historySpan covers every zone's history window", () => {
  const now = new Date("2026-12-11T10:30:00Z");
  const span = historySpan(now);
  assert.deepEqual(span, { from: "2026-11-10", to: "2026-12-12" });
  for (const tz of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "Etc/GMT+12", "Europe/Paris", "UTC"]) {
    const [lo, hi] = historyWindow(todayIso(tz, now));
    assert.ok(span.from <= lo && hi <= span.to, tz);
  }
});

test("dayRolled notices midnight in any known zone, not a zone that just appeared", () => {
  const zones = ["Europe/Paris", "America/New_York"];
  const evening = zoneDays(zones, new Date("2026-12-11T22:59:00Z"));
  const parisMidnight = zoneDays(zones, new Date("2026-12-11T23:01:00Z"));
  const nyLate = zoneDays(zones, new Date("2026-12-12T04:59:00Z"));
  assert.equal(dayRolled(evening, zoneDays(zones, new Date("2026-12-11T22:59:59Z"))), false);
  assert.equal(dayRolled(evening, parisMidnight), true);
  assert.equal(dayRolled(parisMidnight, nyLate), false);
  assert.equal(dayRolled(nyLate, zoneDays(zones, new Date("2026-12-12T05:01:00Z"))), true);
  assert.equal(dayRolled(zoneDays(["Europe/Paris"], new Date("2026-12-11T22:59:00Z")), zoneDays(["Europe/Paris", "Pacific/Kiritimati"], new Date("2026-12-11T22:59:30Z"))), false);
});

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
