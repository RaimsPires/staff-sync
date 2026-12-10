# Production checklist

What is left before StaffSync can go to production, and what is already done.
Ticked items are finished and committed on `integration/all-branches`; the commit is in brackets.
Details and evidence: `docs/production-readiness/` (audit) and `INTEGRATION-STATUS.md` (change log).
The "Feature gaps" section mirrors every open item of `INTEGRATION-STATUS.md`; an item closed in one is ticked in both.

Last updated: 2026-12-10 (feature gaps from INTEGRATION-STATUS.md added)

## Needs you (Claude cannot do these)

- [ ] Fix GitHub billing so CI runs, then `gh run rerun 48424271738`
- [ ] Rotate `JWT_SECRET` and `SERVER_PEPPER` (the old values are in git history, commit 9784b93), then add the gitleaks fingerprint to `.gitleaksignore`
- [ ] Decide mobile managed (prebuild) vs bare, then run `eas init` (needed for builds **and** push notifications)
- [ ] Give the Sentry DSNs (backend, admin, mobile)
- [ ] Decide on `xlsx` in the admin: SheetJS tarball, switch to exceljs, or accept the risk
- [ ] Test on real devices (1 iOS, 1 Android) and in a browser: full sign-in, check-in, offline, push
- [ ] Set `FORWARDED_ALLOW_IPS` to the load balancer address when deploying

## P0: blockers before any production launch

- [x] Consolidate all branches into `integration/all-branches` (backup tags made)
- [x] Production-readiness audit written (`docs/production-readiness/`)
- [x] Backend tests green and reproducible: `make backend-test-isolated` (cfb35aa)
- [x] CI pipeline for backend, admin, mobile, secrets scan and audits (2cacbb2); Makefile mirrors it (c8d50dc)
- [x] Production config guard: app refuses to start with default secrets or unsafe settings (d4830a4)
- [x] Dependency vulnerabilities: Next upgraded (f4ced8d), admin (0472883), mobile (47a00a5), backend 0 known (cfb35aa); only `xlsx` left (needs you)
- [x] Secrets removed from `.env.example` (c8d50dc)
- [ ] Remove or hide admin demo data in production builds (first part done: c560510)
- [ ] `eas.json` with dev / preview / production profiles (after the managed vs bare decision)
- [ ] Sentry in backend, admin and mobile (after DSNs)
- [ ] Real-device and browser test pass (needs you)

## P1: before the first paying customer

- [x] Docker image hardened: multi-stage, non-root, healthcheck, workers (d5c1a04)
- [x] Deleted employees' photo and avatar files removed by the retention job (dc9a526)
- [x] Cross-company (IDOR) tests on all 99 id routes (ebfec5f, cf3da0b)
- [x] Rate limit sees the real client IP behind a proxy; login lockout confirmed server-side (d6abf6a)
- [x] Mobile offline queue encrypted and wiped on sign-out (3737854)
- [x] Push token registered on every launch and cleared on sign-out (67b5212); real builds still need `eas init`
- [x] Admin edits protected against overwriting each other (If-Match) and long lists fully paged (67db8d4)
- [ ] Admin: a failed background save reloads everything and drops other unsaved edits
- [ ] Backend: site-manager role is skipped for users who already have another role
- [x] Scheduled report emails are sent: the worker runs them every hour (checked 2026-12-10, no change needed)
- [ ] Production domain setup: CORS and login cookie need admin and API on the same site
- [ ] Employee CSV import, badge and PIN wired in the admin
- [ ] Justify or remove the mobile calendar permission
- [ ] iOS privacy manifest, Play data-safety answers, privacy policy, data-retention doc, store assets
- [ ] Staging environment, deploy and rollback runbook
- [ ] Database backups with a tested restore
- [ ] iOS App Attest, or a written risk acceptance

## P2: hardening and scale

- [ ] Load tests with thresholds
- [ ] Metrics, alerting and dashboards
- [ ] End-to-end tests in CI (Maestro for mobile, Playwright for admin)
- [ ] Security scans: DAST, MobSF, SAST
- [ ] Admin accessibility audit and browser matrix
- [ ] Runbooks, published OpenAPI, infrastructure as code

## Feature gaps (from INTEGRATION-STATUS.md)

Smaller gaps than the P0/P1 items above, but real work. Grouped by area.

### Test data and environment
- [ ] Re-seed the database before real-phone testing (`make reset && make seed`): earlier end-to-end runs left check-ins, leave requests, a balance adjustment, and Amina bound to device `e2e-device-0001`
- [ ] Live pushes need the worker running (`make worker`); `make dev` starts only the API. Pushes arrive up to ~5 s late (relay runs every 5 s)

### Mobile
- [ ] Dev selfie and proxy-photo uploads are skipped (no object store); the server gets a placeholder key
- [ ] `UNSCHEDULED` error mapping unverified; unknown sync errors become a generic validation error

### Admin: demo data still showing
- [ ] Still demo-only screens: SSO buttons, forgot password, sign-up/onboarding, invite page, profile (password/2FA/sessions), settings, plans/billing, users and roles, audit, reports, alerts, dashboard, live, attendance, schedules, leave
- [ ] Static demo data (alerts, live feed, reports, users, audit) may still show next to real data
- [ ] Attendance, live board, alerts and dashboard are built on a day-of-month model with numeric ids: breaks across month ends; other-day dashboard figures are still made up (`dayFactor`)
- [ ] Saved views and the "Paris late" default view are demo data; filters still offer demo branch codes
- [ ] Employee profile's leave tab and the employee workspace are still demo data
- [x] Unused demo exports removed from `admin/src/data/live.ts` (c560510)

### Admin: employees, sites and branches
- [ ] Branch admins appear as "admin" in the workspace picker
- [ ] Employee `access` always "employee", attendance rate 0, plan limit hardcoded 20, "invited"/resend invite never calls the API, PIN lost on edit
- [ ] Not saved: site break minutes, branch holidays/workflow/admins
- [ ] Unverified: whether deactivated sites appear in `GET /sites`
- [ ] `ss_auth` cookie is only a presence marker; the real auth check is client-side
- [ ] Employee documents (contracts, IDs) have no backend
- [ ] A shared schedule can't be edited from one person's profile; device tab has no login history (server keeps none)
- [ ] Site detail: map positions are approximate, managers without a dashboard account can't be removed, "arrival time" is a monthly average
- [ ] Issuing a badge switches the employee to "no smartphone" mode (no invitation possible until reverted)
- [ ] Sites page headcounts are filled once at sign-in and go stale

### Admin: sign-in, sign-up and invitations
- [ ] SSO (Google/Microsoft) buttons show "not available yet" (no provider configured)
- [ ] CSV import in the sign-up wizard's team step imports nothing; the old demo `/invite?state=` page still exists
- [ ] Wizard plan step only records the choice; the wizard can't resume if the browser is closed halfway
- [ ] Sign-in form counts attempts in the browser (display only; the server enforces the real lockout)

### Admin: users and roles
- [ ] Revoking removes the person's roles, so they disappear instead of showing "revoked"; "Restore" cannot work
- [ ] "Resend invitation" is only a toast (no endpoint); the invited person's name comes from the email address
- [ ] A custom role's scope is not saved; some server permissions (e.g. "recommend leave") are hidden in the editor
- [ ] Built-in "Employee" role is hidden from the dashboard
- [ ] "Roles preview" stays client-side (server preview endpoint unused)

### Admin: settings, billing and profile
- [ ] No server field for: company address, date/time format, week start, overtime rules, "ignore missing check-out", payroll export, SSO, per-city holiday calendar, extra SMS roles; webhook event "schedule published" is dropped
- [ ] "Missing check-out: ignore" is saved as "flag for review"; sync delay and accuracy limits must be whole numbers the server accepts
- [ ] Settings "Billing" and "Danger zone" cards still demo (billing and company deletion not wired)
- [ ] Billing needs Stripe keys and prices; plan names/prices/features are admin copy; monthly vs yearly not read back
- [ ] Profile "Edit details": email, phone, time zone don't persist; backup codes can't be regenerated without turning 2FA off and on

### Admin: reports and audit
- [ ] "Leave" report type removed (server has no leave report)
- [ ] Audit log has no per-site data (filters removed, scope always "Company", "open target" is a toast); actor devices come from the user agent
- [x] Scheduled report emails are sent (worker job every hour)

### Admin: leave
- [ ] Creating/editing leave types and allowances in Settings is still local
- [ ] "Notify the employee" switch in the leave drawer is not sent
- [ ] Leave attachments: document viewer is a mock; no admin endpoint for a download link
- [ ] Approval stage is inferred; "stage date" and "cancelled on" not available
- [ ] Demo DB has no holiday calendar; leave inbox limited to the latest 200 requests
- [ ] Half days: only the start half is shown
- [ ] No live updates for leave: a request approved elsewhere shows only after reload (WebSocket leave events are ignored)

### Admin: schedules
- [ ] Publishing always sends `confirm_conflicts: true`, so detected conflicts are published silently; should call `/schedules/validate` first
- [ ] Overnight shifts are cut at midnight; resizing them is ignored
- [ ] A shift cannot be unassigned; employee groups don't exist on the server
- [ ] Approved leave overlapping a draft shift is not applied on publish
- [ ] Planner loads one fixed window; no live updates for schedules
- [ ] Planner identifies people by name (two employees with the same name get confused)

### Admin: dashboard, live board and attendance
- [ ] Attention panel actions (clear flag, close missing check-out, remind, notify uncovered) change local state only
- [ ] Trend chart only shows days with data; "vs yesterday" changes are flat
- [ ] Past days cover the current month only; unrecorded absences undercount "expected"
- [ ] Live board clock uses the first site's time zone for every site
- [ ] Live board "remind" bulk action is a toast; row "call" shows a made-up number
- [ ] Proxy check-ins from the dashboard show as "admin", not "proxy"
- [ ] Job titles mapped best-effort (default "site technician")
- [ ] Approving a non-flagged record does nothing on the server (UI-only state); needs a decision: add backend support or remove the action
- [ ] Flag review (`reviewFlag`) never exercised with a real flagged record
- [ ] Record notes and edit history only show for the current session
- [ ] Attendance page covers the current month only; export uses loaded rows only
- [ ] "Add record" only lists employees with a shift today; evidence attachments not uploaded
- [ ] WebSocket reconnect/backoff and paused state never tested in a browser

### Admin: alerts
- [ ] Escalation targets need the users permission (Escalate hidden otherwise)
- [ ] Reject has one server outcome ("absent" vs "invalid" kept locally); "resolved by" not returned
- [ ] List shows distance wording only after opening detail; history empty; selfies not displayed; map pin bearing is made up
- [ ] Uncovered-intervention alerts have no title/slot text
- [ ] Call/message buttons are toasts

### Housekeeping
- [x] `messages.mo` committed and lint clean
- [x] Work committed; working tree clean

