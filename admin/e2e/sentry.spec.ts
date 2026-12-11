import { expect, test } from "@playwright/test";
import { GLITCHTIP_URL } from "./env";

/** Run by playwright.sentry.config.ts only: a browser error reaches the local GlitchTip through the Sentry SDK. */
const glitchtip = process.env.E2E_GLITCHTIP ? (JSON.parse(process.env.E2E_GLITCHTIP) as { dsn: string; token: string }) : null;

test("a client error in the admin arrives in GlitchTip", async ({ page }) => {
  test.skip(!glitchtip, "GlitchTip is not running on http://localhost:8001: start it with `make sentry-up` (then `make sentry-bootstrap`) to run this check.");
  const marker = `e2e-sentry-check-${Date.now()}`;

  const sent = page.waitForRequest((r) => r.url().startsWith(`${GLITCHTIP_URL}/api/`) && r.method() === "POST", { timeout: 20_000 });
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
  // An uncaught error, like a bug in a click handler: Sentry's global handler reports it.
  await page.evaluate((m) => { setTimeout(() => { throw new Error(m); }, 0); }, marker);
  await sent;

  const headers = { authorization: `Bearer ${glitchtip!.token}` };
  await expect
    .poll(
      async () => {
        const r = await fetch(`${GLITCHTIP_URL}/api/0/projects/staffsync/admin/issues/?query=${encodeURIComponent(marker)}`, { headers });
        if (!r.ok) return `HTTP ${r.status}`;
        const issues = (await r.json()) as { title?: string }[];
        return issues.some((i) => i.title?.includes(marker)) ? "found" : `not yet (${issues.length} issues)`;
      },
      { timeout: 60_000, intervals: [1000, 2000, 3000], message: `issue "${marker}" in GlitchTip's admin project` },
    )
    .toBe("found");
});
