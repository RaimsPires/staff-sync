# Production checklist

Ordered as the fastest path to a production launch: work top to bottom.
Ticked items are finished and committed on `integration/all-branches` (commit in brackets); they are collected in **Done** at the bottom.
This list mirrors every open item of `INTEGRATION-STATUS.md`; an item closed in one is ticked in both.
Details and evidence: `docs/production-readiness/` (audit) and `INTEGRATION-STATUS.md` (change log).

**Speed rule:** for a screen or button that shows fake data or does nothing, *hide it in production* now and build it after launch. "Wire or hide" below means: wire it if the API already supports it, otherwise hide it.

Last updated: 2026-12-10 (reordered for the fastest path to production)

## Step 0: needs you (start these now, they run in parallel with my work)

- [ ] Fix GitHub billing so CI runs, then `gh run rerun 48424271738`
- [ ] Rotate `JWT_SECRET` and `SERVER_PEPPER` (old values are in git history, commit 9784b93), then add the gitleaks fingerprint to `.gitleaksignore`
- [ ] Decide mobile managed (prebuild) vs bare, then run `eas init` (needed for builds **and** push notifications)
- [ ] Give the Sentry DSNs (backend, admin, mobile)
- [ ] Decide on `xlsx` in the admin: SheetJS tarball, switch to exceljs, or accept the risk
- [ ] Decide on billing at launch: give Stripe keys and prices, or launch without paid plans (then the billing screens get hidden)
- [ ] Decide on single sign-on at launch: configure Google/Microsoft, or hide the SSO buttons

## Step 1: no fake data, no lost data (P0, I can do all of this)

Customers must never see demo data, and nothing they type may be silently lost.

### 1a. Demo data out of production

- [ ] Remove or hide admin demo data in production builds (first part done: c560510)
- [ ] Static demo data (alerts, live feed, reports, users, audit) may still show next to real data
- [ ] Still demo-only screens, wire or hide each: SSO buttons, forgot password, sign-up/onboarding, invite page, profile (password/2FA/sessions), settings, plans/billing, users and roles, audit, reports, alerts, dashboard, live, attendance, schedules, leave
- [ ] Saved views and the "Paris late" default view are demo data; filters still offer demo branch codes
- [ ] Employee profile's leave tab and the employee workspace are still demo data
- [ ] Dashboard other-day figures are made up (`dayFactor`); remove them
- [ ] Old demo page `/invite?state=` still exists; remove it
- [ ] Settings "Billing" and "Danger zone" cards are demo; wire or hide

### 1b. Buttons that pretend to work (wire or hide)

- [ ] Approving a non-flagged record does nothing on the server; add backend support or remove the action
- [ ] Dashboard attention panel actions (clear flag, close missing check-out, remind, notify uncovered) change local state only
- [ ] Live board "remind" bulk action is a toast; row "call" shows a made-up number
- [ ] Alert call/message buttons are toasts
- [ ] "Resend invitation" is only a toast (no endpoint)
- [ ] "Notify the employee" switch in the leave drawer is not sent
- [ ] Sign-up wizard team-step CSV import imports nothing
- [ ] Leave attachment viewer is a mock (no admin download endpoint)

### 1c. Edits that are silently lost or saved wrong

- [ ] A failed background save reloads everything and drops other unsaved edits
- [ ] Settings with no server field reset on reload (company address, date/time format, week start, overtime rules, "ignore missing check-out", payroll export, per-city holiday calendar, extra SMS roles); hide them. Webhook event "schedule published" is dropped
- [ ] "Missing check-out: ignore" is saved as "flag for review"
- [ ] Profile "Edit details": email, phone, time zone don't persist; hide them
- [ ] Not saved: site break minutes, branch holidays/workflow/admins
- [ ] Employee: PIN lost on edit; plan limit hardcoded 20; `access` always "employee"
- [ ] Creating/editing leave types and allowances in Settings is still local
- [ ] A custom role's scope is not saved
- [ ] Revoking removes the person's roles, so they vanish and "Restore" cannot work

### 1d. Wrong business results

- [ ] Publishing a schedule sends `confirm_conflicts: true`, so leave/holiday/overlap conflicts are published silently; show `/schedules/validate` results first
- [ ] Approved leave overlapping a draft shift is not applied when the schedule is published
- [ ] Backend: site-manager role is skipped for users who already have another role
- [ ] Attendance, live board, alerts and dashboard use a day-of-month model: breaks across month ends (first day of each month)

## Step 2: deployable (P0/P1 infrastructure)

- [ ] Production domain setup: CORS and login cookie need admin and API on the same site
- [ ] Object storage (R2/S3) configured: without it selfie and proxy-photo uploads are skipped and the server stores a placeholder
- [ ] Worker runs in production next to the API (`make worker` locally; pushes, webhooks, reminders, reports, retention all depend on it)
- [ ] Set `FORWARDED_ALLOW_IPS` to the load balancer address
- [ ] Sentry in backend, admin and mobile (after DSNs)
- [ ] `eas.json` with dev / preview / production profiles (after the managed vs bare decision)
- [ ] Staging environment, deploy and rollback runbook
- [ ] Database backups with a tested restore

## Step 3: verified end to end

- [ ] Re-seed the database first (`make reset && make seed`): earlier runs left check-ins, leave requests, a balance adjustment, and Amina bound to device `e2e-device-0001`
- [ ] Test on real devices (1 iOS, 1 Android) and in a browser: sign-in, check-in, offline queue, selfie upload, push, token refresh (needs you)
- [ ] Verify the `UNSCHEDULED` error on mobile; unknown sync errors become a generic validation error
- [ ] Exercise flag review (`reviewFlag`) with a real flagged record
- [ ] Test WebSocket reconnect/backoff and the paused state in a browser
- [ ] Verify whether deactivated sites appear in `GET /sites`

## Step 4: app stores (needed to publish the mobile app)

- [ ] Justify or remove the mobile calendar permission
- [ ] iOS privacy manifest, Play data-safety answers, privacy policy, data-retention doc, store assets
- [ ] iOS App Attest, or a written risk acceptance

**Launch here.** Everything below can follow after the first customers.

## Step 5: after launch, features and polish

### Employees, sites and branches

- [ ] Employee CSV import, badge and PIN wired in the admin
- [ ] Issuing a badge switches the employee to "no smartphone" mode (no invitation possible until reverted)
- [ ] Employee attendance rate shows 0; "invited" status not read from the API
- [ ] Branch admins appear as "admin" in the workspace picker
- [ ] Employee documents (contracts, IDs) have no backend
- [ ] A shared schedule can't be edited from one person's profile; device tab has no login history (server keeps none)
- [ ] Site detail: map positions are approximate, managers without a dashboard account can't be removed, "arrival time" is a monthly average
- [ ] Sites page headcounts are filled once at sign-in and go stale
- [ ] `ss_auth` cookie is only a presence marker; the real auth check is client-side (the API checks every call, so this is cosmetic)

### Sign-in, users and roles

- [ ] Wizard plan step only records the choice; the wizard can't resume if the browser is closed halfway
- [ ] Sign-in form counts attempts in the browser (display only; the server enforces the real lockout)
- [ ] Invited person's name comes from the email address
- [ ] Some server permissions (e.g. "recommend leave") are hidden in the role editor
- [ ] Built-in "Employee" role is hidden from the dashboard
- [ ] "Roles preview" stays client-side (server preview endpoint unused)
- [ ] Backup codes can't be regenerated without turning 2FA off and on

### Billing and settings

- [ ] Plan names/prices/features are the admin's own copy; monthly vs yearly not read back (after Stripe is set up)
- [ ] Sync delay and accuracy limits must be whole numbers the server accepts (errors show as a toast)

### Leave

- [ ] Approval stage is inferred; "stage date" and "cancelled on" not available
- [ ] No holiday calendar in the demo DB; leave inbox limited to the latest 200 requests
- [ ] Half days: only the start half is shown
- [ ] No live updates for leave: a request approved elsewhere shows only after reload

### Schedules

- [ ] Overnight shifts are cut at midnight; resizing them is ignored
- [ ] A shift cannot be unassigned; employee groups don't exist on the server
- [ ] Planner loads one fixed window; no live updates for schedules
- [ ] Planner identifies people by name (two employees with the same name get confused)

### Dashboard, live board and attendance

- [ ] Trend chart only shows days with data; "vs yesterday" changes are flat
- [ ] Past days cover the current month only; unrecorded absences undercount "expected"
- [ ] Attendance page covers the current month only; export uses loaded rows only
- [ ] Live board clock uses the first site's time zone for every site
- [ ] Proxy check-ins from the dashboard show as "admin", not "proxy"
- [ ] Job titles mapped best-effort (default "site technician")
- [ ] Record notes and edit history only show for the current session
- [ ] "Add record" only lists employees with a shift today; evidence attachments not uploaded

### Alerts

- [ ] Escalation targets need the users permission (Escalate hidden otherwise)
- [ ] Reject has one server outcome ("absent" vs "invalid" kept locally); "resolved by" not returned
- [ ] List shows distance wording only after opening detail; history empty; selfies not displayed; map pin bearing is made up
- [ ] Uncovered-intervention alerts have no title/slot text

### Reports and audit

- [ ] "Leave" report type removed (server has no leave report)
- [ ] Audit log has no per-site data (filters removed, scope always "Company", "open target" is a toast); actor devices come from the user agent

## Step 6: hardening and scale (P2)

- [ ] Load tests with thresholds
- [ ] Metrics, alerting and dashboards
- [ ] End-to-end tests in CI (Maestro for mobile, Playwright for admin)
- [ ] Security scans: DAST, MobSF, SAST
- [ ] Admin accessibility audit and browser matrix
- [ ] Runbooks, published OpenAPI, infrastructure as code

## Done

- [x] Consolidate all branches into `integration/all-branches` (backup tags made)
- [x] Production-readiness audit written (`docs/production-readiness/`)
- [x] Backend tests green and reproducible: `make backend-test-isolated` (cfb35aa)
- [x] CI pipeline for backend, admin, mobile, secrets scan and audits (2cacbb2); Makefile mirrors it (c8d50dc)
- [x] Production config guard: app refuses to start with default secrets or unsafe settings (d4830a4)
- [x] Dependency vulnerabilities: Next upgraded (f4ced8d), admin (0472883), mobile (47a00a5), backend 0 known (cfb35aa); only `xlsx` left (needs you)
- [x] Secrets removed from `.env.example` (c8d50dc)
- [x] Docker image hardened: multi-stage, non-root, healthcheck, workers (d5c1a04)
- [x] Deleted employees' photo and avatar files removed by the retention job (dc9a526)
- [x] Cross-company (IDOR) tests on all 99 id routes (ebfec5f, cf3da0b)
- [x] Rate limit sees the real client IP behind a proxy; login lockout confirmed server-side (d6abf6a)
- [x] Mobile offline queue encrypted and wiped on sign-out (3737854)
- [x] Push token registered on every launch and cleared on sign-out (67b5212); real builds still need `eas init`
- [x] Admin edits protected against overwriting each other (If-Match) and long lists fully paged (67db8d4)
- [x] Scheduled report emails are sent: the worker runs them every hour (checked 2026-12-10)
- [x] Unused demo exports removed from `admin/src/data/live.ts` (c560510)
- [x] `messages.mo` committed and lint clean
- [x] Work committed; working tree clean
