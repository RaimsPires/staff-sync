import { expect, test } from "@playwright/test";
import { openAs } from "../helpers";

test("the dashboard opens on today's figures for the seeded company", async ({ page }) => {
  await openAs(page, "/dashboard", "Overview");
  await expect(page.getByRole("link", { name: /^Expected today \d+/ })).toBeVisible();
  await expect(page.getByText("Live map")).toBeVisible();
  // The map's site pins (Leaflet markers have no box of their own, so check they are there rather than "visible").
  await expect(page.getByRole("button", { name: /Akwa/ }).first()).toBeAttached();
  await expect(page.getByRole("button", { name: /Bonanjo/ }).first()).toBeAttached();
});

test("punctuality shows a number, not NaN, before anyone has checked in", async ({ page }) => {
  await openAs(page, "/dashboard", "Overview");
  await expect(page.getByText("Douala HQ").first()).toBeVisible();
  await expect(page.getByText("NaN%")).toHaveCount(0);
});
