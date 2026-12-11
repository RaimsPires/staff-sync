# Local mail/storage, Step 0/2 code halves, Playwright + Maestro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox syntax.

**Goal:** Mailpit + SeaweedFS (S3) for local tests; close the code-only Step 0/2 checklist work; Playwright (admin) and Maestro (iOS) e2e runs that save a screenshot of every screen into a local gallery.

**Spec:** the approved plan at /Users/raimspires/.claude/plans/pasted-content-id-e30d-you-ar-moonlit-clarke-of-5d0556e0-3193-4363-8a1c-2055a0024162.md (user grill answers: iOS simulator only; add MinIO; git-ignored `screenshots/` + index.html gallery; do the code half of half-human items, leave them unticked with "code ready, needs you: X").

## Global Constraints
- Branch `feat/local-infra-e2e` in the main checkout (no worktrees). Never push, force-push, rewrite history, or delete/rename branches. Plain separate git commands. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Never print secrets; never edit `backend/.env`, `admin/.env.local` or `mobile/.env` (user's real values) — only `*.example` files.
- All new containers bind to 127.0.0.1 only. Mailpit SMTP 1025 / UI 8025; SeaweedFS S3 API 8333 (user's choice: MinIO no longer publishes images); bucket `staffsync`.
- Backend errors: Conflict 409 code; Forbidden 403; NotFound 404; ValidationFailed 400 VALIDATION; BusinessRule 422. New backend messages need messages.pot + fr .po entries.
- Admin strings in en and fr (edit message JSON only with the Edit tool; check-i18n rejects mojibake). `make admin`, `make mobile`, backend tests must pass.
- New dependencies: vet with supermatt:dependency-vetting before adding (official publishers only: @playwright/test by Microsoft, @sentry/* by Sentry, Maestro by mobile.dev via its Homebrew tap).
- Screenshots and Playwright/Maestro output are git-ignored.

## Review Focus
1. A fresh clone running `make dev` with the example env gets working mail (Mailpit) and uploads (SeaweedFS) without editing anything.
2. A branch create/update with another company's holiday calendar is refused, and no reader ever returns another company's holidays.
3. Sentry code paths are no-ops with no DSN (no crash, no network).
4. e2e runs are repeatable: they start from a reset+seeded DB and don't depend on the wall clock (shifts 08:00–17:00 Douala) unless the test pins the clock.
5. The screenshot gallery covers every admin route and every mobile tab screen.

---


- **Workflow:**
  - A working branch `feat/local-infra-e2e` off `main`, created in this checkout with no worktree.
  - Spec and plan docs; subagent-driven development.
  - Sonnet implementers and reviewers, Haiku for small re-reviews.
  - One final Sonnet review, then merge into `main` locally and delete only this branch.
  - Never push.
- **Your local env:** `backend/.env` points at a real external SMTP server and is never edited. Only `.env.example` changes. I'll tell you which lines to switch.

### Task 1: Local mail and storage
- In `backend/docker-compose.yml`, add:
  - `mailpit`: SMTP on 127.0.0.1:1025, web UI on 127.0.0.1:8025.
  - `seaweedfs` (`chrislusf/seaweedfs`, `weed mini`): S3 API on 127.0.0.1:8333; the `staffsync` bucket is created at start-up (S3_BUCKET) with fixed dev-only keys; its default CORS allows the dashboard origin. (The user chose SeaweedFS after MinIO went source-only.)
- `backend/.env.example` defaults: Mailpit SMTP (localhost, 1025, no STARTTLS) and SeaweedFS R2 settings (R2_ENDPOINT_URL=http://localhost:8333, R2_BUCKET=staffsync, dev keys), with comments for production.
- `scripts/dev.sh` prints the Mailpit and SeaweedFS URLs.
- Add a root `make reset`, which the checklist already uses.
- Update UI-TEST-GUIDE (codes and links are now in Mailpit).
- **Seed:** give one test employee (Joseph) an email address, so mobile sign-in codes go through Mailpit and Maestro can read them. Update the logins table.

### Task 2: Holiday calendar security fix (Step 2)
- In `branches/service.py` create and update, reject a calendar from another company with 404 or 422, following the existing pattern.
- Defence in depth: the three holiday readers also filter by `company_id`.
- Tests: tenant-isolation tests for create, update and reading holidays.

### Task 3: Production code halves (Steps 0 and 2)
- **Sentry, off unless a DSN is set:**
  - Initialise the worker in `workers/settings.py` on startup.
  - Admin: `@sentry/nextjs`, env `NEXT_PUBLIC_SENTRY_DSN`.
  - Mobile: `@sentry/react-native` with its Expo plugin, env `EXPO_PUBLIC_SENTRY_DSN`.
  - Vet both packages before adding them.
- **Local Sentry via Docker (user Q5: GlitchTip):** add GlitchTip (Sentry-compatible) to `backend/docker-compose.yml` under compose profile `observability`: `glitchtip-web` (UI on 127.0.0.1:8001), `glitchtip-worker`, its own small Postgres and Redis (separate volumes; don't share staffsync's DB). `scripts/dev.sh` starts the profile by default (flag `--no-sentry` skips it). A one-shot bootstrap (script or documented `make sentry-bootstrap`) creates an org, a project per app (backend, admin, mobile) and prints the three DSNs; `.env.example` files show where to paste them. Verify an error raised in backend, admin and mobile lands in GlitchTip.
- **Worker:**
  - Make the Dockerfile healthcheck role-aware (an env `ROLE=api|worker`; the worker check uses an arq health-check or process test).
  - Add `deploy/compose.prod.example.yml` with api, worker and a one-shot migrate service.
  - Document `FORWARDED_ALLOW_IPS` in `.env.example`.
- **Backups:**
  - `scripts/db-backup.sh` and `scripts/db-restore.sh` (pg_dump custom format), with make targets.
  - A `make backup-restore-test` that dumps the local database, restores it into a scratch database and compares row counts.
- **Docs:**
  - `docs/deploy-runbook.md`: deploy, migrate, rollback, staging, domain and CORS, R2, Sentry, backups, the order of steps, and which env vars to set.
- **Mobile:** `mobile/eas.json` with development, preview and production profiles; it works for both a managed and a bare setup.

### Task 4: Playwright for the admin
- Add `@playwright/test` (vetted) and the Chromium download, plus `admin/playwright.config.ts`.
- `admin/e2e/` contains:
  - **Global setup:** `make reset`/seed, then wait for the API and the admin.
  - **Helpers:** sign in with the seeded owner, and read email through the Mailpit API (`localhost:8025/api/v1`).
  - **Flows:**
    - sign in and out, and a wrong password;
    - invite a user and read the invitation in Mailpit;
    - attendance: add a record, the overlap block, the presets, a deep link;
    - users: revoke refused with `MANAGES_SITES`, then revoke and restore an employee-user;
    - settings: a save, and a failure that keeps other edits (via request interception);
    - schedules: create and publish, and the profile draft badge;
    - month-start date check using Playwright's clock (`page.clock`) set to the 1st;
    - public /terms, /privacy and /status.
  - **Screens spec:** visit every admin route, plus key drawers and dialogs, and save `screenshots/admin/NN-name.png`.
- Add `make e2e-admin`.

### Task 5: Maestro for the iOS simulator
- Install Maestro and Java 17 with Homebrew; you approved this in Q1.
- `mobile/.maestro/` contains:
  - a sign-in flow: phone and password, then the code read from Mailpit with a `runScript` HTTP call;
  - check-in with a mocked simulator location;
  - schedule, leave request, chat, profile and settings;
  - a `takeScreenshot` on every screen into `screenshots/mobile/`.
- Add `make e2e-mobile`: boots the simulator, builds and installs the dev app (`npx expo run:ios`) if missing, then runs the flows.

### Task 6: Gallery and docs
- A script builds `screenshots/index.html`, with admin and mobile sections and a thumbnail grid with labels. Add `make screens` to run both suites and the gallery.
- Add `screenshots/` and `admin/test-results` to `.gitignore`.
- **Checklist:**
  - Tick the holiday-calendar fix.
  - Add a note "code ready, needs you: …" to Sentry, worker, FORWARDED_ALLOW_IPS, backups, staging/runbook and eas.json.
  - Tick or reword the Step 3 items that the e2e runs now cover.
- Add an INTEGRATION-STATUS entry.

## Verification
- `make backend-test-isolated` (full suite), `make admin`, `make mobile`.
- `make dev` brings up Mailpit and SeaweedFS, and the Mailpit UI shows an invitation email after an invite.
- `make backup-restore-test` passes.
- `make e2e-admin` passes and writes admin screenshots.
- `make e2e-mobile` passes on the iOS simulator and writes mobile screenshots.
- `screenshots/index.html` opens and shows every screen.
- I'll send you the gallery path, and the list of what still needs you.
