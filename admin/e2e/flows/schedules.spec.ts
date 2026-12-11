import { expect, test, type Page } from "@playwright/test";
import { openAs, toast } from "../helpers";

test.describe.configure({ mode: "serial" });

// An evening shift, so it never overlaps the seeded 08:00–17:00 day shift.
const NAME = `Evening crew ${Date.now() % 100000}`;
const EMPLOYEE = "Grace Tabi";

async function openScheduleTab(page: Page) {
  await page.goto("/employees");
  await page.getByRole("link", { name: new RegExp(EMPLOYEE) }).click();
  await expect(page.getByRole("heading", { level: 1, name: EMPLOYEE })).toBeVisible();
  await page.getByRole("tab", { name: /^Schedule/ }).click();
  return page.getByRole("heading", { level: 2, name: "Recurring schedules" }).locator("xpath=ancestor::section[1]");
}

test("a new schedule saved as a draft shows the draft badge on the employee's profile", async ({ page }) => {
  await openAs(page, "/schedules", "Schedules");
  await page.getByRole("button", { name: "New schedule" }).click();
  const d = page.getByRole("dialog").filter({ hasText: "Create schedule" });
  await d.getByRole("textbox", { name: "Schedule name" }).fill(NAME);
  await d.getByRole("checkbox", { name: new RegExp(EMPLOYEE) }).check();
  await d.getByRole("combobox", { name: "Site" }).selectOption({ label: "Akwa Warehouse" });
  await d.getByRole("textbox", { name: "Start", exact: true }).fill("18:00");
  await d.getByRole("textbox", { name: "End", exact: true }).fill("22:00");
  await expect(d.getByText("Applies to 1 employee")).toBeVisible();
  await d.getByRole("button", { name: "Save as draft" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByText(/unpublished/i).first()).toBeVisible();

  const section = await openScheduleTab(page);
  await expect(section.getByText("18:00 – 22:00")).toBeVisible();
  await expect(section.getByText("Draft — not published")).toBeVisible();
});

test("publishing the changes removes the draft badge", async ({ page }) => {
  await openAs(page, "/schedules", "Schedules");
  const publish = page.getByRole("button", { name: "Publish changes" });
  await expect(publish).toBeEnabled();
  await publish.click();
  const d = page.getByRole("dialog").filter({ hasText: "Publish schedule changes" });
  await d.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(toast(page, "Schedule published")).toBeVisible();
  await expect(page.getByText("All changes published")).toBeVisible();

  const section = await openScheduleTab(page);
  await expect(section.getByText("18:00 – 22:00")).toBeVisible();
  await expect(section.getByText("Draft — not published")).toHaveCount(0);
});
