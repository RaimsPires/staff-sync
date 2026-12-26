import { execFileSync } from "node:child_process";
import { expect, request, type Page } from "@playwright/test";
import { API_URL, MAILPIT_URL, OWNER, TZ } from "./env";

/**
 * The API rate-limits sign-ins per address (20 a minute) and every test signs in from 127.0.0.1, so clear the e2e
 * Redis db's limiter counters first. Only Redis db 7 (the e2e stack's) is touched.
 */
export function clearRateLimits(): void {
  const keys = execFileSync("docker", ["exec", "staffsync-redis", "redis-cli", "-n", "7", "--scan", "--pattern", "LIMITS:*"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .concat(execFileSync("docker", ["exec", "staffsync-redis", "redis-cli", "-n", "7", "--scan", "--pattern", "rl:user:*"], { encoding: "utf8" }).split("\n").filter(Boolean));
  if (keys.length) execFileSync("docker", ["exec", "staffsync-redis", "redis-cli", "-n", "7", "DEL", ...keys]);
}

export const emailInput = (page: Page) => page.getByRole("textbox", { name: "Work email" });
export const passwordInput = (page: Page) => page.locator('input[autocomplete="current-password"]');

/**
 * Sign in through the form and land on the workspace picker. The seeded owner has one company, which the sign-in
 * already opens, so tests then go straight to a page with `page.goto` (no workspace click: see the report's bug list,
 * choosing a workspace drops the session on the next full page load).
 */
export async function signIn(page: Page, user: { email: string; password: string } = OWNER): Promise<void> {
  clearRateLimits();
  await page.goto("/sign-in");
  await emailInput(page).fill(user.email);
  await passwordInput(page).fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/workspaces");
  await expect(page.getByRole("heading", { name: "Choose a workspace" })).toBeVisible();
}

/** Sign in, then open an admin page and wait for its heading. */
export async function openAs(page: Page, path: string, heading?: string | RegExp): Promise<void> {
  await signIn(page);
  await page.goto(path);
  if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

/** The toast region's latest message. */
export const toast = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });

// --- Mailpit -------------------------------------------------------------------------------------------------------

export interface MailSummary {
  ID: string;
  Subject: string;
  Created: string;
  To: { Address: string }[];
}

/** Mailpit is shared with `make dev`: delete only the messages sent to `address` (nothing else). */
export async function deleteMailTo(address: string): Promise<void> {
  const ids = (await searchMail(`to:${address}`)).map((m) => m.ID);
  if (ids.length) {
    const r = await fetch(`${MAILPIT_URL}/messages`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ IDs: ids }) });
    if (!r.ok) throw new Error(`Mailpit delete: ${r.status}`);
  }
}

export async function searchMail(query: string): Promise<MailSummary[]> {
  const r = await fetch(`${MAILPIT_URL}/search?query=${encodeURIComponent(query)}`);
  if (!r.ok) throw new Error(`Mailpit search: ${r.status} (is Mailpit up on :8025?)`);
  return ((await r.json()) as { messages: MailSummary[] }).messages;
}

/** Wait for the newest message to `address`, then return its subject, text and HTML. */
export async function waitForMail(address: string, timeoutMs = 20_000): Promise<{ subject: string; text: string; html: string }> {
  let found: MailSummary | undefined;
  await expect.poll(async () => (found = (await searchMail(`to:${address}`))[0]), { timeout: timeoutMs, message: `an e-mail to ${address}` }).toBeTruthy();
  const r = await fetch(`${MAILPIT_URL}/message/${found!.ID}`);
  const m = (await r.json()) as { Subject: string; Text: string; HTML: string };
  return { subject: m.Subject, text: m.Text, html: m.HTML };
}

// --- dates ---------------------------------------------------------------------------------------------------------

/** `YYYY-MM-DD` of an instant in the company zone. */
export function isoInZone(at: Date, tz = TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// --- API -----------------------------------------------------------------------------------------------------------

/** Call the e2e API as the seeded owner, to set up what a test needs. */
export async function ownerApi() {
  clearRateLimits();
  const anonymous = await request.newContext();
  const login = await (await anonymous.post(`${API_URL}/auth/login`, { data: { email: OWNER.email, password: OWNER.password } })).json();
  const api = await request.newContext({ extraHTTPHeaders: { authorization: `Bearer ${login.tokens?.access_token ?? login.access_token}` } });
  const check = async <T>(path: string, r: Awaited<ReturnType<typeof api.get>>): Promise<T> => {
    expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBe(true);
    return (await r.json()) as T;
  };
  return {
    get: async <T = unknown>(path: string) => check<T>(path, await api.get(`${API_URL}${path}`)),
    post: async <T = unknown>(path: string, data: unknown) => check<T>(path, await api.post(`${API_URL}${path}`, { data })),
  };
}
