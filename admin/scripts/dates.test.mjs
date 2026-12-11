// Checks for src/lib/dates.ts. Run with `yarn test` (node --experimental-strip-types --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysIso, daysBetween, HISTORY_DAYS, historySpan, historyWindow, isoOfInstant, labelOfIso, dayRolled, lastWeekdayBefore, mondayOf, monthDaysIso, pickerMonths, todayIso, weekdayLabels, weekdayOfIso, zoneDays } from "../src/lib/dates.ts";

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

test("isoOfInstant always writes YYYY-MM-DD, zero-padded, in any zone", () => {
  const shape = /^\d{4}-\d{2}-\d{2}$/;
  for (const tz of ["UTC", "Europe/Paris", "America/New_York", "Asia/Kolkata", "Pacific/Kiritimati", "Etc/GMT+12"]) {
    for (const at of ["2026-01-05T12:00:00Z", "2026-09-09T00:30:00Z", "2026-12-31T23:59:59Z", new Date("2027-02-01T06:00:00Z")]) {
      assert.match(isoOfInstant(at, tz), shape, `${tz} ${at}`);
    }
  }
  assert.equal(isoOfInstant("2026-01-05T12:00:00Z", "UTC"), "2026-01-05");
  assert.equal(isoOfInstant("2026-12-31T23:30:00Z", "Pacific/Kiritimati"), "2027-01-01");
  assert.equal(isoOfInstant("2027-01-01T05:00:00Z", "America/New_York"), "2027-01-01");
  assert.equal(isoOfInstant("2027-01-01T04:59:00Z", "America/New_York"), "2026-12-31");
  assert.equal(todayIso("Asia/Kolkata", new Date("2026-03-04T19:00:00Z")), "2026-03-05");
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

test("weekdayOfIso counts from Monday", () => {
  assert.equal(weekdayOfIso("2026-12-07"), 0);
  assert.equal(weekdayOfIso("2026-12-11"), 4);
  assert.equal(weekdayOfIso("2026-12-13"), 6);
});

test("lastWeekdayBefore is strictly before today, within a week", () => {
  assert.equal(lastWeekdayBefore("2026-12-11", 0), "2026-12-07");
  assert.equal(lastWeekdayBefore("2026-12-07", 0), "2026-11-30");
  assert.equal(lastWeekdayBefore("2026-12-08", 0), "2026-12-07");
  assert.equal(lastWeekdayBefore("2027-01-03", 0), "2026-12-28");
});

test("pickerMonths covers the window, split at month boundaries", () => {
  const one = pickerMonths("2026-01-31");
  assert.deepEqual(one.map((m) => [m.month, m.lead, m.days.length]), [["2026-01", 3, 31]]);
  assert.equal(one[0].days[0], "2026-01-01");
  const two = pickerMonths("2026-12-11");
  assert.deepEqual(two.map((m) => [m.month, m.lead, m.days.length]), [["2026-11", weekdayOfIso("2026-11-11"), 20], ["2026-12", 1, 11]]);
  assert.equal(two[0].days[0], "2026-11-11");
  assert.equal(two[1].days.at(-1), "2026-12-11");
  const leap = pickerMonths("2024-03-01");
  assert.deepEqual(leap.map((m) => [m.month, m.days.length]), [["2024-01", 1], ["2024-02", 29], ["2024-03", 1]]);
  for (const t of ["2026-12-11", "2026-03-01", "2027-01-15"]) assert.equal(pickerMonths(t).flatMap((m) => m.days).length, HISTORY_DAYS);
});

test("monthDaysIso lists the whole month of a date, leap years included", () => {
  const dec = monthDaysIso("2026-12-11");
  assert.equal(dec.length, 31);
  assert.equal(dec[0], "2026-12-01");
  assert.equal(dec[30], "2026-12-31");
  assert.equal(monthDaysIso("2028-02-29").length, 29);
  assert.equal(monthDaysIso("2027-02-01").length, 28);
});

test("mondayOf finds the week's Monday, across month and year ends", () => {
  assert.equal(mondayOf("2026-12-14"), "2026-12-14");
  assert.equal(mondayOf("2026-12-13"), "2026-12-07");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  assert.equal(mondayOf("2027-01-03"), "2026-12-28");
  assert.equal(mondayOf("2026-03-01"), "2026-02-23");
});

test("weekdayLabels start on Monday", () => {
  assert.deepEqual(weekdayLabels("en", "short"), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(weekdayLabels("fr", "narrow").length, 7);
});
