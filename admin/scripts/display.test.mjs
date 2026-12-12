// Checks for the time zone lists and the dashboard punctuality figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AFRICA_TIMEZONES, ALL_TIMEZONES } from "../src/data/timezones.ts";
import { punctuality } from "../src/features/dashboard/metrics.ts";

test("the time zone list offers the main African zones, each one valid", () => {
  for (const z of ["Africa/Douala", "Africa/Abidjan", "Africa/Lagos", "Africa/Dakar", "Africa/Nairobi", "Africa/Johannesburg", "Africa/Cairo", "Africa/Casablanca", "Africa/Algiers", "Africa/Accra"]) {
    assert.ok(AFRICA_TIMEZONES.includes(z), z);
  }
  for (const z of ALL_TIMEZONES) assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: z }), z);
  assert.equal(new Set(ALL_TIMEZONES).size, ALL_TIMEZONES.length);
});

const org = { branches: [{ id: "b1", name: "HQ", siteIds: ["s1", "s2"] }] };
const site = (id, present, late) => ({ id, name: id, branchId: "b1", present, late });

test("punctuality has no percentage when nobody has checked in", () => {
  const [row] = punctuality([site("s1", 0, 0), site("s2", 0, 0)], "branch", org);
  assert.equal(row.noData, true);
  assert.equal(Number.isNaN(row.onTimePct), false);
  assert.equal(Number.isNaN(row.latePct), false);
});

test("punctuality computes the on-time share and puts sites without data last", () => {
  const rows = punctuality([site("s1", 10, 1), site("s2", 0, 0)], "site", org);
  assert.deepEqual(rows.map((r) => r.key), ["s1", "s2"]);
  assert.equal(rows[0].onTimePct, 90);
  assert.equal(rows[0].noData, false);
});
