import { expect, test, type Page } from "@playwright/test";
import { COMPANY } from "../env";
import { openAs, toast } from "../helpers";

test.describe.configure({ mode: "serial" });

const section = (page: Page, name: string) => page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name });
/** The "Edit" button of the card whose heading is `heading`. */
const editCard = (page: Page, heading: string) =>
  page.getByRole("heading", { level: 2, name: heading }).locator("xpath=ancestor::*[.//button[normalize-space()='Edit']][1]").getByRole("button", { name: "Edit" });
const dialog = (page: Page) => page.getByRole("dialog");

async function renameCompany(page: Page, name: string) {
  await section(page, "Company profile").click();
  await editCard(page, "Company profile").click();
  await dialog(page).getByRole("textbox", { name: "Company name" }).fill(name);
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
}

// Whatever a test did (or where it stopped), put the seeded name back so later specs and the screenshots see it.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openAs(page, "/settings", "Company profile");
  const seeded = await expect(page.getByRole("main").getByText(COMPANY, { exact: true })).toBeVisible({ timeout: 5_000 }).then(() => true, () => false);
  if (seeded) return;
  await renameCompany(page, COMPANY);
  await page.reload();
  await expect(page.getByRole("main").getByText(COMPANY, { exact: true })).toBeVisible();
});

test("a settings change is saved on the server", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  const renamed = `${COMPANY} (e2e)`;
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/v1/company") && r.request().method() === "PATCH");
  await renameCompany(page, renamed);
  await expect(toast(page, "Saved")).toBeVisible();
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.getByRole("main").getByText(renamed, { exact: true })).toBeVisible();
});

test("a failed save undoes only that change and keeps the other edits", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");

  // First edit: the company rename, saved for real.
  const renamed = `${COMPANY} (kept)`;
  const renameSaved = page.waitForResponse((r) => r.url().endsWith("/api/v1/company") && r.request().method() === "PATCH");
  await renameCompany(page, renamed);
  expect((await renameSaved).ok()).toBe(true);

  // Second edit: the attendance-rules PATCH is answered with a 500. (A second edit cannot start while one is still
  // pending: the app's busy overlay blocks the page during every write, so the edits are sequential.)
  await page.route("**/api/v1/settings/attendance", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    await route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Forced failure", detail: "Forced failure (e2e)", status: 500, code: "E2E_FORCED" }) });
  });
  await section(page, "Attendance rules").click();
  await editCard(page, "Punctuality").click();
  await dialog(page).getByRole("spinbutton").first().fill("25");
  await dialog(page).getByRole("button", { name: "Save" }).click();

  // Only the failed change is undone; the rename stays.
  await expect(toast(page, "Forced failure")).toBeVisible();
  await expect(page.getByRole("main").getByText("25 min")).toHaveCount(0);
  await expect(page.getByRole("main").getByText("10 min").first()).toBeVisible();
  await section(page, "Company profile").click();
  await expect(page.getByRole("main").getByText(renamed, { exact: true })).toBeVisible();

  // The server agrees: the rename was saved, the rule was not.
  await page.unroute("**/api/v1/settings/attendance");
  await page.reload();
  await expect(page.getByRole("main").getByText(renamed, { exact: true })).toBeVisible();
  await section(page, "Attendance rules").click();
  await expect(page.getByRole("main").getByText("10 min").first()).toBeVisible();
});

// App bug: the time zone list (data/settings.ts) has only European and overseas-French zones, so a company in
// Africa/Douala (the seeded one) sees "Europe/Paris" pre-selected in the Company profile dialog.
test.fixme("the company profile dialog shows the company's own time zone", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  await editCard(page, "Company profile").click();
  await expect(dialog(page).getByRole("combobox", { name: "Default timezone" })).toHaveValue("Africa/Douala");
});
