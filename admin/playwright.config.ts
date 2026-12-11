import { defineConfig, devices } from "@playwright/test";
import { ADMIN_URL, API_URL } from "./e2e/env";

/**
 * Admin end-to-end run. Starts its own stack on spare ports, beside (never instead of) `make dev`:
 *   API :8010 and worker on a fresh `staffsync_e2e` database (reset and seeded on every run), Redis db 7,
 *   admin :3010 built into `.next-e2e`. Mail goes to Mailpit (:8025), files to SeaweedFS (:8333).
 * `make e2e-admin` runs everything; `make screens-admin` only the screenshot tour. See e2e/README.md.
 */
/** E2E_REUSE=1: use an e2e stack you already started by hand (while writing tests); the database is not reset then. */
const REUSE = !!process.env.E2E_REUSE;

export default defineConfig({
  testDir: "./e2e",
  // Every test signs in, and the API keeps one shared seeded company: run one test at a time, in file order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: ADMIN_URL,
    locale: "en-US",
    timezoneId: "Africa/Douala",
    viewport: { width: 1440, height: 900 },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /sentry\.spec\.ts/ }],
  webServer: [
    {
      // Fresh database (drop, create, migrate, seed), then the API.
      command: "./e2e/stack/api.sh",
      url: `${API_URL}/health/live`,
      timeout: 240_000,
      reuseExistingServer: REUSE,
    },
    // The worker has no port to wait for (jobs queue in Redis until it picks them up). With E2E_REUSE you run your own.
    ...(REUSE ? [] : [{ command: "./e2e/stack/worker.sh" }]),
    {
      command: "./e2e/stack/admin.sh",
      url: `${ADMIN_URL}/sign-in`,
      timeout: 300_000,
      reuseExistingServer: REUSE,
    },
  ],
});
