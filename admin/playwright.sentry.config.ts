import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

/**
 * Error reporting check, kept apart from the main run (`make e2e-admin` runs it last; it skips itself when the local
 * GlitchTip is not up). Builds the admin with NEXT_PUBLIC_SENTRY_DSN set to the local GlitchTip "admin" project and
 * serves it on :3011 (its own build directory), then e2e/sentry.spec.ts throws an error in the page and reads it back
 * through GlitchTip's API. No API server is needed: the page used is public.
 */
if (process.env.E2E_GLITCHTIP === undefined) {
  // Runs once in the runner; the test workers inherit the value. Empty = GlitchTip is down: the spec skips.
  // GlitchTip up but its bootstrap failing makes the script exit non-zero: the run stops here with its output.
  process.env.E2E_GLITCHTIP = execFileSync("./e2e/stack/glitchtip.sh", { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}
const glitchtip = process.env.E2E_GLITCHTIP ? (JSON.parse(process.env.E2E_GLITCHTIP) as { dsn: string; token: string }) : null;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /sentry\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3011", locale: "en-US", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: glitchtip
    ? {
        command: "./e2e/stack/admin.sh",
        url: "http://localhost:3011/terms",
        timeout: 300_000,
        reuseExistingServer: false,
        env: { NEXT_DIST_DIR: ".next-e2e-sentry", E2E_ADMIN_PORT: "3011", NEXT_PUBLIC_SENTRY_DSN: glitchtip.dsn, NEXT_PUBLIC_SENTRY_ENVIRONMENT: "e2e" },
      }
    : undefined,
});
