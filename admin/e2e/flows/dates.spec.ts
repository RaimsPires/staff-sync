import { expect, test } from "@playwright/test";
import { COMPANY } from "../env";
import { openAs } from "../helpers";

// The browser's clock is pinned to the first of a month (09:00 in Douala), so "today", "yesterday" and the presets
// cross a month and a year boundary. The server keeps its real clock: these checks only read the browser's dates.
const FIRST = new Date("2027-01-01T09:00:00+01:00");

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIRST);
});

test("the dashboard on the 1st: today, yesterday and the picker span the month change", async ({ page }) => {
  await openAs(page, "/dashboard", "Overview");
  const banner = page.getByRole("banner");
  await expect(banner).toContainText(COMPANY, { timeout: 20_000 });
  await expect(banner).toContainText("Today · Fri, Jan 1");
  await expect(banner).toContainText("Africa/Douala");

  await page.getByRole("button", { name: "Today, Fri, Jan 1" }).click();
  const picker = page.getByRole("dialog", { name: "Choose a date" });
  await expect(picker.getByText("December 2026")).toBeVisible();
  await expect(picker.getByText("January 2027")).toBeVisible();
  await expect(picker.getByRole("button", { name: "Fri, Jan 1" })).toHaveAttribute("aria-pressed", "true");

  await picker.getByRole("button", { name: "Yesterday" }).click();
  await expect(page.getByRole("button", { name: /Thu, Dec 31/ })).toBeVisible();
});

test("attendance presets on the 1st reach back into the previous month and year", async ({ page }) => {
  await openAs(page, "/attendance", "Attendance records");
  await expect(page.getByRole("banner")).toContainText("Africa/Douala", { timeout: 20_000 });
  await page.getByRole("button", { name: "Today", exact: true }).click();
  const presets = { Today: "Jan 1", Yesterday: "Dec 31", "Last 7 days": "Dec 26 – Jan 1", "Last 30 days": "Dec 3 – Jan 1" };
  for (const [name, span] of Object.entries(presets)) await expect(page.getByRole("button", { name: `${name} ${span}` })).toBeVisible();
});
