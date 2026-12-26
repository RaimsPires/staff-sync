import { expect, test } from "@playwright/test";
import { openAs } from "../helpers";

// The e2e stack builds the admin with NEXT_PUBLIC_BILLING_ENABLED and NEXT_PUBLIC_SSO_ENABLED unset:
// billing and SSO are not offered at launch. (The flags turning them on is covered in scripts/launch-flags.test.mjs.)

test("sign-in offers no Google or Microsoft button", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in to StaffSync" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Google|Microsoft/ })).toHaveCount(0);
});

test("no billing entries in the sidebar or the settings menu", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  await expect(page.getByRole("link", { name: /Upgrade/ })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Billing" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: "Danger zone" })).toBeVisible();
});

test("the plans page is not served", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  await page.goto("/settings/plans");
  // Next streams the page, so the status can already be 200; the page itself is the not-found one.
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Choose|Upgrade|Subscribe/ })).toHaveCount(0);
});

test("terms and privacy do not speak of billing or Stripe", async ({ page }) => {
  for (const path of ["/terms", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("article")).not.toContainText(/Stripe|billing|free trial/i);
  }
});
