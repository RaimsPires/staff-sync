import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { COMPANY } from "./env";
import { deleteMailTo, signIn, waitForMail } from "./helpers";

/**
 * Screenshot tour: every admin route (admin/src/app), the key drawers and dialogs, the public pages and the signed-out
 * screens, in English, saved as full-page PNGs to <repo>/screenshots/admin/NN-name.png (git-ignored).
 * `make screens-admin` runs only this file.
 */
const OUT = path.resolve(__dirname, "../../screenshots/admin");
let n = 0;

/** Let the page settle (data loaded, map tiles in, animations done), then save it. */
async function shot(page: Page, name: string, target?: Locator): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined); // live pages keep polling
  await page.waitForTimeout(600);
  n += 1;
  const file = path.join(OUT, `${String(n).padStart(2, "0")}-${name}.png`);
  if (target) await target.screenshot({ path: file, animations: "disabled" });
  else await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
}

async function visit(page: Page, url: string, heading: string | RegExp | null, name: string): Promise<void> {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, ...(heading ? { name: heading } : {}) }).first()).toBeVisible();
  await shot(page, name);
}

async function hrefs(page: Page, selector: string): Promise<string[]> {
  return page.locator(selector).evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
}

/** Close a dialog, drawer or popover: Escape, then a click on the backdrop for popovers that ignore Escape. */
async function close(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  const backdrop = page.locator("div.fixed.inset-0").last();
  if (await backdrop.isVisible().catch(() => false)) await backdrop.click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(250);
}

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

let page: Page;
test.beforeAll(async ({ browser }: { browser: Browser }) => {
  rmSync(OUT, { recursive: true, force: true }); // no stale shots from screens that were renamed or removed
  mkdirSync(OUT, { recursive: true });
  page = await browser.newPage({ locale: "en-US", timezoneId: "Africa/Douala", viewport: { width: 1440, height: 900 } });
});
test.afterAll(async () => {
  await page.close();
});

test("signed out: sign-in, public and auth pages", async () => {
  await visit(page, "/sign-in", "Sign in to StaffSync", "sign-in");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await shot(page, "sign-in-errors");
  await visit(page, "/terms", "Terms of Service", "terms");
  await visit(page, "/privacy", "Privacy Policy", "privacy");
  await visit(page, "/status", "System status", "status");
  await page.goto("/reset-password");
  await shot(page, "reset-password");
  await page.goto("/onboarding");
  await shot(page, "onboarding");
  await page.goto("/sso");
  await shot(page, "sso");
});

test("dashboard pages", async () => {
  await signIn(page);
  await shot(page, "workspaces");

  await visit(page, "/dashboard", "Overview", "dashboard");
  await expect(page.getByRole("banner")).toContainText(COMPANY);
  await page.getByRole("button", { name: /^Today,/ }).click();
  await shot(page, "dashboard-date-picker");
  await close(page);
  await page.getByRole("button", { name: "Notifications" }).click();
  await shot(page, "notifications-menu");
  await close(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await shot(page, "account-menu");
  await close(page);

  await visit(page, "/live", null, "live-board");

  await visit(page, "/attendance", "Attendance records", "attendance");
  await page.getByRole("button", { name: "Add manual record" }).first().click();
  await shot(page, "attendance-add-record");
  await close(page);
  await page.getByRole("row").nth(1).getByRole("cell").nth(2).click();
  await expect(page.getByRole("dialog", { name: "Attendance record" })).toBeVisible();
  await shot(page, "attendance-record-drawer");
  await close(page);

  await visit(page, "/alerts", null, "alerts");
  await visit(page, "/chat", null, "chat");

  await visit(page, "/employees", "Employees", "employees");
  await page.getByRole("button", { name: "Add employee" }).click();
  await shot(page, "employees-add-drawer");
  await close(page);
  await page.getByRole("button", { name: "Import CSV" }).click();
  await shot(page, "employees-import");
  await close(page);
  const employee = (await hrefs(page, "a[href^='/employees/']"))[0];
  await page.goto(employee);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "employee-profile");
  for (const tab of ["Attendance", "Schedule", "Leave", "Device"]) {
    const t = page.getByRole("tab", { name: new RegExp(`^${tab}`) });
    if (await t.count()) {
      await t.first().click();
      await shot(page, `employee-profile-${tab.toLowerCase()}`);
    }
  }

  await visit(page, "/sites", "Branches & sites", "sites-branches");
  const site = (await hrefs(page, "a[href^='/sites/']")).find((h) => /^\/sites\/[0-9a-f-]{36}$/.test(h))!;
  expect(site, "a link to a site from the branches view").toBeTruthy();
  await page.getByRole("tab", { name: "Sites" }).click();
  await shot(page, "sites-list");
  await page.goto(site);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "site-detail");
  await page.getByRole("button", { name: /QR/ }).first().click();
  await shot(page, "site-qr-dialog");
  await close(page);
  await page.goto(`${site}/edit`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "site-edit");
  await page.goto("/sites/new");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "site-new");

  await visit(page, "/schedules", "Schedules", "schedules-week");
  await page.getByRole("button", { name: "Month" }).click();
  await shot(page, "schedules-month");
  await page.getByRole("button", { name: "New schedule" }).click();
  await shot(page, "schedules-new-schedule");
  await close(page);
  await page.getByRole("button", { name: "Add shift" }).click();
  await shot(page, "schedules-add-shift");
  await close(page);

  await visit(page, "/leave", "Leave", "leave-requests");
  await page.getByRole("tab", { name: "Calendar" }).click();
  await shot(page, "leave-calendar");
  await page.getByRole("tab", { name: "Balances" }).click();
  await shot(page, "leave-balances");

  await visit(page, "/reports", "Reports", "reports");
  await page.getByRole("button", { name: /^Timesheet/ }).click();
  await shot(page, "report-timesheet");

  await visit(page, "/users", "Users & Roles", "users");
  await page.getByRole("button", { name: "Invite user" }).click();
  await shot(page, "users-invite-dialog");
  await close(page);
  await page.getByRole("tab", { name: /^Roles/ }).click();
  await shot(page, "users-roles");
  await page.goto("/users/roles/new");
  await expect(page.getByRole("heading", { name: "Permissions" })).toBeVisible(); // the role editor has no h1
  await shot(page, "role-new");
  await page.goto("/users");
  await page.getByRole("tab", { name: /^Roles/ }).click();
  await page.getByRole("article").filter({ hasText: "Site manager" }).getByRole("button", { name: /^(View|Edit)$/ }).click();
  await page.waitForURL(/\/users\/roles\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Permissions" })).toBeVisible();
  await shot(page, "role-edit");

  await visit(page, "/audit", "Audit log", "audit");

  await visit(page, "/settings", "Company profile", "settings-company");
  for (const section of ["Attendance rules", "Leave policies", "Notifications", "Integrations", "Billing", "Danger zone"]) {
    await page.getByRole("navigation", { name: "Settings" }).getByRole("button", { name: section }).click();
    await expect(page.getByRole("heading", { level: 1, name: section })).toBeVisible();
    await shot(page, `settings-${section.toLowerCase().replace(/\W+/g, "-")}`);
  }
  await page.goto("/settings/plans");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "settings-plans");

  await page.goto("/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "profile");
  for (const tab of ["Security", "Notifications"]) {
    const t = page.getByRole("tab", { name: tab });
    if (await t.count()) {
      await t.first().click();
      await shot(page, `profile-${tab.toLowerCase()}`);
    }
  }
});

test("invitation page from a real invite e-mail", async () => {
  const email = `e2e-screens-${Date.now()}@example.com`;
  await page.goto("/users");
  await page.getByRole("button", { name: "Invite user" }).click();
  const d = page.getByRole("dialog").filter({ hasText: "Invite user" });
  await d.getByRole("textbox", { name: "Email" }).fill(email);
  await d.getByText("Read-only viewer", { exact: true }).click();
  await d.getByRole("button", { name: "Send invite" }).click();
  const mail = await waitForMail(email);
  const link = mail.text.match(/https?:\/\/\S+\/invite\/[\w-]+/)![0];
  await deleteMailTo(email);

  const signedOut = await page.context().browser()!.newPage({ locale: "en-US", timezoneId: "Africa/Douala", viewport: { width: 1440, height: 900 } });
  await signedOut.goto(new URL(link).pathname);
  await expect(signedOut.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(signedOut, "invite-accept");
  await signedOut.close();
});
