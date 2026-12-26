import { expect, test, type Page } from "@playwright/test";
import { addDays, isoInZone, openAs, ownerApi, toast } from "../helpers";

test.describe.configure({ mode: "serial" });

// A day before the seeded schedules start (they begin yesterday), so the only record that day is the one we add:
// the test does not depend on the time of day the run happens at.
const DAY = addDays(isoInZone(new Date()), -5);
const EMPLOYEE = "Paul Mbella";
const SITE = "Akwa Warehouse";
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

const addDialog = (page: Page) => page.getByRole("dialog").filter({ hasText: "Add manual record" });

async function fillRecord(page: Page, from: string, to: string) {
  await page.getByRole("button", { name: "Add manual record" }).first().click();
  const d = addDialog(page);
  await d.getByRole("textbox", { name: "Employee" }).fill("Paul");
  await d.getByRole("button", { name: new RegExp(EMPLOYEE) }).click();
  await d.getByLabel("Date", { exact: true }).fill(DAY);
  await d.getByLabel("Check-in", { exact: true }).fill(from);
  await d.getByLabel("Check-out", { exact: true }).fill(to);
  await d.getByRole("textbox", { name: /Reason/ }).fill("No phone that day, confirmed by the site manager (e2e)");
  return d;
}

test("an admin adds a manual record for a past day", async ({ page }) => {
  await openAs(page, "/attendance", "Attendance records");
  const d = await fillRecord(page, "08:05", "17:00");
  const created = page.waitForResponse((r) => r.url().includes("/api/v1/attendance") && r.request().method() === "POST");
  await d.getByRole("button", { name: "Add record" }).click();
  expect((await created).ok()).toBe(true);
  await expect(toast(page, `Manual record added for ${EMPLOYEE}`)).toBeVisible();
  await expect(d).toBeHidden();

  // It is on the server: a deep link to that day lists it.
  await page.goto(`/attendance?date=${DAY}`);
  const row = page.getByRole("row").filter({ hasText: EMPLOYEE });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("08:05");
  await expect(row).toContainText(SITE);
});

test("someone with no shift can be picked, at one of their sites", async ({ page }) => {
  const api = await ownerApi();
  const sites = await api.get<{ items?: { id: string; branch_id: string; name: string }[] } & { id: string; branch_id: string; name: string }[]>("/sites");
  const site = (sites.items ?? sites).find((s) => s.name === SITE)!;
  await api.post("/employees", { full_name: "Ines Offday", employee_no: "E-9100", phone: "+237699009100", branch_id: site.branch_id, site_ids: [site.id], has_smartphone: false, send_invite: false });

  await openAs(page, "/attendance", "Attendance records");
  await page.getByRole("button", { name: "Add manual record" }).first().click();
  const d = addDialog(page);
  await d.getByRole("textbox", { name: "Employee" }).fill("Ines");
  await d.getByRole("button", { name: /Ines Offday/ }).click();
  await expect(d.getByRole("combobox").first()).toHaveValue(site.id);
  await d.getByLabel("Date", { exact: true }).fill(DAY);
  await d.getByRole("textbox", { name: /Reason/ }).fill("Worked on a day off (e2e)");
  await d.getByRole("button", { name: "Add record" }).click();
  await expect(toast(page, "Manual record added for Ines Offday")).toBeVisible();
});

test("a second record that overlaps the first is blocked", async ({ page }) => {
  await openAs(page, `/attendance?date=${DAY}`, "Attendance records");
  await expect(page.getByRole("row").filter({ hasText: EMPLOYEE })).toHaveCount(1);
  const d = await fillRecord(page, "09:00", "12:00");
  await expect(d.getByRole("alert").filter({ hasText: "Overlaps an existing record" })).toBeVisible();

  let posted = false;
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/v1/attendance")) posted = true; });
  await d.getByRole("button", { name: "Add record" }).click();
  await expect(d.getByText("Fix 1 issue to add this record")).toBeVisible();
  expect(posted).toBe(false);

  // "Open existing record" leads to the record we added.
  await d.getByRole("link", { name: "Open existing record" }).click();
  const drawer = page.getByRole("dialog", { name: "Attendance record" });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText(EMPLOYEE);
});

test("deep links preset the status, site and day filters", async ({ page }) => {
  await openAs(page, "/attendance", "Attendance records");
  const siteId = await page.getByRole("combobox", { name: "Site", exact: true }).locator("option", { hasText: SITE }).getAttribute("value");
  expect(siteId).toBeTruthy();

  await page.goto(`/attendance?status=absent&site=${siteId}`);
  await expect(page.getByRole("heading", { level: 1, name: "Attendance records" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Site", exact: true })).toHaveValue(siteId!);
  await expect(page.getByRole("button", { name: "Absent", exact: true })).toBeVisible();

  await page.goto(`/attendance?date=${DAY}`);
  await expect(page.getByRole("button", { name: dayLabel(DAY) })).toBeVisible();
  // A date outside the loaded window falls back to today.
  await page.goto("/attendance?date=1999-01-01");
  await expect(page.getByRole("button", { name: "Today", exact: true })).toBeVisible();
});

test("the date presets span the right days (browser clock pinned)", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00+01:00"));
  await openAs(page, "/attendance", "Attendance records");
  await expect(page.getByRole("banner")).toContainText("Africa/Douala", { timeout: 20_000 }); // the company's zone has loaded
  await page.getByRole("button", { name: "Today", exact: true }).click();
  const presets = { Today: "Dec 15", Yesterday: "Dec 14", "Last 7 days": "Dec 9 – Dec 15", "Last 30 days": "Nov 16 – Dec 15" };
  for (const [name, span] of Object.entries(presets)) await expect(page.getByRole("button", { name: `${name} ${span}` })).toBeVisible();

  await page.getByRole("button", { name: "Last 7 days Dec 9 – Dec 15" }).click();
  await expect(page.getByRole("button", { name: "Last 7 days", exact: true })).toBeVisible();
  await expect(page.getByText(/records · last 7 days/i)).toBeVisible();
});

test("attendance rows show the employee's own number", async ({ page }) => {
  await openAs(page, `/attendance?date=${DAY}`, "Attendance records");
  await expect(page.getByRole("row").filter({ hasText: EMPLOYEE })).toContainText("E-003");
});
