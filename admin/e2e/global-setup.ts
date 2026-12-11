import { mkdirSync } from "node:fs";
import path from "node:path";
import { API_URL } from "./env";

/**
 * Runs after the web servers are up (playwright.config.ts `webServer`): the API's start script has already reset and
 * seeded the `staffsync_e2e` database. Here we only check the stack answers and prepare the screenshot folder.
 */
export default async function globalSetup(): Promise<void> {
  const ready = await fetch(`${API_URL}/health/ready`);
  if (!ready.ok) throw new Error(`e2e API not ready: ${ready.status} ${await ready.text()}`);
  const mail = await fetch("http://localhost:8025/api/v1/info").catch(() => null);
  if (!mail?.ok) throw new Error("Mailpit is not answering on http://localhost:8025");
  mkdirSync(path.resolve(__dirname, "../../screenshots/admin"), { recursive: true });
}
