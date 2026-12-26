import { expect, request, test, type APIRequestContext, type WebSocketRoute } from "@playwright/test";
import { API_URL, OWNER } from "../env";
import { clearRateLimits, openAs, toast } from "../helpers";

test.describe.configure({ mode: "serial" });

// People with no schedule: a check-in on their behalf is always flagged "unscheduled", at any time of day.
const FLAGGED = "Nadia Essomba";
const PUSHED = "Luc Abanda";
const HELD = "Rose Ndedi";

let api: APIRequestContext;
let site: { id: string; branch_id: string };

async function ok<T = unknown>(path: string, data: unknown): Promise<T> {
  const r = await api.post(`${API_URL}${path}`, { data });
  expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBe(true);
  return (await r.json()) as T;
}

async function checkIn(fullName: string, no: string): Promise<void> {
  const emp = await ok<{ id: string }>("/employees", { full_name: fullName, employee_no: no, phone: `+23769900${no.slice(2)}`, branch_id: site.branch_id, site_ids: [site.id], has_smartphone: false, send_invite: false });
  await ok("/attendance/proxy/check-in", { employee_id: emp.id, site_id: site.id, client_event_id: `e2e-${no}-in`, accept_unscheduled: true, reason: "e2e: no phone on site" });
}

test.beforeAll(async () => {
  clearRateLimits();
  const anonymous = await request.newContext();
  const login = await (await anonymous.post(`${API_URL}/auth/login`, { data: { email: OWNER.email, password: OWNER.password } })).json();
  api = await request.newContext({ extraHTTPHeaders: { authorization: `Bearer ${login.tokens?.access_token ?? login.access_token}` } });
  const sites = await (await api.get(`${API_URL}/sites`)).json();
  site = (sites.items ?? sites)[0];
});

test("a flagged check-in is reviewed from its record", async ({ page }) => {
  await checkIn(FLAGGED, "E-9001");
  await openAs(page, "/attendance", "Attendance records");
  const row = page.getByRole("row").filter({ hasText: FLAGGED });
  await row.click();
  const drawer = page.getByRole("dialog", { name: "Attendance record" });
  await expect(drawer.getByText("Flagged check-in")).toBeVisible();
  await drawer.getByRole("button", { name: "Approve — valid check-in" }).click();
  await expect(toast(page, /Flag approved/)).toBeVisible();

  // It stuck: after a reload there is nothing left to review.
  await page.reload();
  await page.getByRole("row").filter({ hasText: FLAGGED }).click();
  await expect(drawer).toContainText(FLAGGED);
  await expect(drawer.getByRole("button", { name: "Approve — valid check-in" })).toHaveCount(0);
});

test("the live board recovers from a dropped socket, and catches up after a pause", async ({ page }) => {
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/ws\?ticket=/, (ws) => {
    ws.connectToServer();
    sockets.push(ws);
  });
  await openAs(page, "/live");
  await expect.poll(() => sockets.length).toBeGreaterThan(0);

  const open = sockets.length;
  await sockets[open - 1].close();
  await expect.poll(() => sockets.length).toBeGreaterThan(open);
  await checkIn(PUSHED, "E-9002");
  await expect(page.getByText(PUSHED).first()).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  await checkIn(HELD, "E-9003");
  await page.waitForTimeout(4000); // the push has long arrived; a paused board ignores it
  await expect(page.getByText(HELD)).toHaveCount(0);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText(HELD).first()).toBeVisible();
});
