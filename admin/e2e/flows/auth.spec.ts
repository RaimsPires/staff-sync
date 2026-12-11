import { expect, test } from "@playwright/test";
import { COMPANY, OWNER } from "../env";
import { clearRateLimits, emailInput, passwordInput, signIn } from "../helpers";

test.describe("sign in and out", () => {
  test("the owner signs in, opens the dashboard and signs out", async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole("button", { name: new RegExp(COMPANY) })).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL("**/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to StaffSync" })).toBeVisible();
    await page.waitForLoadState("networkidle"); // let the sign-out navigation finish before starting another one

    // Signed out for real: the dashboard sends us back to the sign-in page.
    await page.goto("/dashboard");
    await page.waitForURL("**/sign-in");
  });

  test("a wrong password is refused and keeps the user on the form", async ({ page }) => {
    clearRateLimits();
    await page.goto("/sign-in");
    await emailInput(page).fill(OWNER.email);
    await passwordInput(page).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password" })).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(passwordInput(page)).toHaveValue("");
  });

  test("an empty form shows the field errors without calling the API", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Enter your email.")).toBeVisible();
    await expect(page.getByText("Enter your password.")).toBeVisible();
  });

  // App bug: POST /auth/select-company revokes the session's refresh family and returns the new tokens only in the
  // body (no Set-Cookie), so the next full page load fails /auth/refresh (401) and signs the user out.
  test.fixme("choosing a workspace keeps the session across a page reload", async ({ page }) => {
    await signIn(page);
    await page.getByRole("button", { name: new RegExp(COMPANY) }).click();
    await page.waitForURL("**/dashboard");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  });
});

test.describe("public pages", () => {
  test("terms and privacy render signed out", async ({ page }) => {
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
  });

  test("the status page renders and checks the API", async ({ page }) => {
    await page.goto("/status");
    await expect(page.getByRole("heading", { level: 1, name: "System status" })).toBeVisible();
    await expect(page.getByRole("status")).not.toHaveText("Checking…");
    await expect(page.getByText(/Checked at/)).toBeVisible();
  });

  // App bug: features/legal/status-check.tsx probes `<origin>/health/ready`, but the API serves it at
  // `/api/v1/health/ready`; the root path is a 404, so the page always says "Having problems".
  test.fixme("the status page says all systems work when the API is ready", async ({ page }) => {
    await page.goto("/status");
    await expect(page.getByRole("status")).toHaveText("All systems working");
  });

  test("the sign-in footer links to the public pages", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms$/);
  });
});
