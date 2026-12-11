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

test("a settings change is saved on the server", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  const renamed = `${COMPANY} (e2e)`;
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/v1/company") && r.request().method() === "PATCH");
  await renameCompany(page, renamed);
  await expect(toast(page, "Saved")).toBeVisible();
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.getByRole("main").getByText(renamed, { exact: true })).toBeVisible();

  await renameCompany(page, COMPANY); // leave the seeded name for the other specs and the screenshots
  await page.reload();
  await expect(page.getByRole("main").getByText(COMPANY, { exact: true })).toBeVisible();
});

test("a failed save undoes only that change and keeps the other edits", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");

  // The attendance-rules PATCH fails (slowly, so another edit goes in while it is pending); everything else is real.
  await page.route("**/api/v1/settings/attendance", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Forced failure", detail: "Forced failure (e2e)", status: 500, code: "E2E_FORCED" }) });
  });

  await section(page, "Attendance rules").click();
  await editCard(page, "Punctuality").click();
  await dialog(page).getByRole("spinbutton").first().fill("25");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("main").getByText("25 min")).toBeVisible(); // applied at once, before the server answers

  const renamed = `${COMPANY} (kept)`;
  await renameCompany(page, renamed);

  await expect(toast(page, "Forced failure")).toBeVisible();
  await section(page, "Attendance rules").click();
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

  await renameCompany(page, COMPANY);
});

// App bug: the time zone list (data/settings.ts) has only European and overseas-French zones, so a company in
// Africa/Douala (the seeded one) sees "Europe/Paris" pre-selected in the Company profile dialog.
test.fixme("the company profile dialog shows the company's own time zone", async ({ page }) => {
  await openAs(page, "/settings", "Company profile");
  await editCard(page, "Company profile").click();
  await expect(dialog(page).getByRole("combobox", { name: "Default timezone" })).toHaveValue("Africa/Douala");
});
