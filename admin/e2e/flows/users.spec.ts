import { expect, test, type Page } from "@playwright/test";
import { EMPLOYEE_WITH_EMAIL, SITE_MANAGER, SITE_MANAGER_SITE } from "../env";
import { deleteMailTo, openAs, toast, waitForMail } from "../helpers";

// Runs in order: the later tests find what the earlier ones changed in the seeded company.
test.describe.configure({ mode: "serial" });

const row = (page: Page, name: string) => page.getByRole("button", { name: `Actions for ${name}` });

async function invite(page: Page, email: string, role: string) {
  await page.getByRole("button", { name: "Invite user" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Invite user" });
  await dialog.getByRole("textbox", { name: "Email" }).fill(email);
  await dialog.getByText(role, { exact: true }).click();
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(toast(page, `Invite sent to ${email}`)).toBeVisible();
}

async function action(page: Page, name: string, label: string) {
  await row(page, name).click();
  await page.getByRole("button", { name: label, exact: true }).click();
}

test("inviting a new user e-mails them a link to the dashboard", async ({ page }) => {
  const email = `e2e-invite-${Date.now()}@example.com`;
  await deleteMailTo(email);
  await openAs(page, "/users", "Users & Roles");
  await invite(page, email, "Read-only viewer");

  const mail = await waitForMail(email);
  expect(mail.subject).toMatch(/invite/i);
  const link = mail.text.match(/https?:\/\/\S+\/invite\/[\w-]+/)?.[0];
  expect(link, "the e-mail carries an /invite/<token> link").toBeTruthy();
  expect(link!.startsWith("http://localhost:3010/invite/")).toBe(true);
  await expect(page.getByText(email, { exact: true })).toBeVisible();

  // The link opens the invitation screen (signed out).
  await page.context().clearCookies();
  await page.goto(link!.replace("http://localhost:3010", ""));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await deleteMailTo(email);
});

test("revoking a site manager is refused and names the sites they manage", async ({ page }) => {
  await openAs(page, "/users", "Users & Roles");
  await action(page, SITE_MANAGER, "Revoke access");
  await page.getByRole("dialog").getByRole("button", { name: "Revoke access" }).click();
  await expect(toast(page, `(sites: ${SITE_MANAGER_SITE})`)).toBeVisible();
  // Still active: the menu offers "Revoke access", not "Restore access".
  await page.reload();
  await row(page, SITE_MANAGER).click();
  await expect(page.getByRole("button", { name: "Revoke access", exact: true })).toBeVisible();
});

test("an employee given dashboard access can be revoked and restored", async ({ page }) => {
  await openAs(page, "/users", "Users & Roles");
  // Joseph is a seeded employee (mobile user); giving him a dashboard role makes him an employee-user. His mail is
  // not read here, and his address is shared with `make dev` (sign-in codes), so Mailpit is left alone.
  await invite(page, EMPLOYEE_WITH_EMAIL.email, "Read-only viewer");
  await expect(row(page, EMPLOYEE_WITH_EMAIL.name)).toBeVisible();

  await action(page, EMPLOYEE_WITH_EMAIL.name, "Revoke access");
  await page.getByRole("dialog").getByRole("button", { name: "Revoke access" }).click();
  await expect(toast(page, `Access revoked for ${EMPLOYEE_WITH_EMAIL.name}`)).toBeVisible();

  await action(page, EMPLOYEE_WITH_EMAIL.name, "Restore access");
  await expect(toast(page, `${EMPLOYEE_WITH_EMAIL.name} can sign in again`)).toBeVisible();

  // The change is on the server: a fresh load shows him without the revoke.
  await page.reload();
  await row(page, EMPLOYEE_WITH_EMAIL.name).click();
  await expect(page.getByRole("button", { name: "Revoke access", exact: true })).toBeVisible();
});

test("the invitation lists the invited role's own perks, not the site manager's", async ({ page }) => {
  const email = `e2e-invite-perks-${Date.now()}@example.com`;
  await openAs(page, "/users", "Users & Roles");
  await invite(page, email, "Read-only viewer");
  const link = (await waitForMail(email)).text.match(/https?:\/\/\S+\/invite\/[\w-]+/)![0];
  await deleteMailTo(email);
  await page.context().clearCookies();
  await page.goto(new URL(link).pathname);
  await expect(page.getByText("View attendance records")).toBeVisible();
  await expect(page.getByText("View and export reports")).toBeVisible();
  await expect(page.getByText("View attendance for your sites")).toHaveCount(0);
  await expect(page.getByText("Check in employees without a smartphone")).toHaveCount(0);
});

test("the invitation form asks for the API's 10-character minimum", async ({ page }) => {
  const email = `e2e-invite-pw-${Date.now()}@example.com`;
  await openAs(page, "/users", "Users & Roles");
  await invite(page, email, "Read-only viewer");
  const link = (await waitForMail(email)).text.match(/https?:\/\/\S+\/invite\/[\w-]+/)![0];
  await deleteMailTo(email);
  await page.context().clearCookies();
  await page.goto(new URL(link).pathname);
  const password = page.getByPlaceholder("At least 10 characters");
  await expect(password).toBeVisible();
  await page.getByLabel("Full name").fill("Invited Person");
  await password.fill("Abcdefg12"); // 9 characters: refused by the form, before any request
  await page.getByRole("button", { name: /^Accept and join/ }).click();
  await expect(page.getByText("Use at least 10 characters with letters and numbers.")).toBeVisible();
});
