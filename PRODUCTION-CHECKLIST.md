# Production checklist

Ordered as the fastest path to a production launch: work top to bottom.
Ticked items are finished and committed (commit in brackets; the 2026-12-12 ones are on `fix/e2e-bugs-launch-prep`, not yet merged); they are collected in **Done** at the bottom.
This list mirrors every open item of `INTEGRATION-STATUS.md`; an item closed in one is ticked in both.
Details and evidence: `docs/production-readiness/` (audit) and `INTEGRATION-STATUS.md` (change log).

**Speed rule:** for a screen or button that shows fake data or does nothing, *hide it in production* now and build it after launch. "Wire or hide" below means: wire it if the API already supports it, otherwise hide it.

Last updated: 2026-12-12 (branch `fix/e2e-bugs-launch-prep`: e2e bug fixes, exceljs, billing and SSO hidden. Full e2e run on the branch passed 2026-12-12: 12/12 Maestro flows, 34 Playwright tests, gallery rebuilt)

## Step 0: needs you (start these now, they run in parallel with my work)

- [ ] Fix GitHub billing so CI runs, then `gh run rerun 48424271738`
- [ ] Rotate `JWT_SECRET` and `SERVER_PEPPER` (old values are in git history, commit 9784b93), then add the gitleaks fingerprint to `.gitleaksignore`
- [x] Decide mobile managed (prebuild) vs bare: **managed** (owner decision; `mobile/ios` and `mobile/android` are generated and git-ignored)
- [ ] Run `eas init` (needed for builds **and** push notifications; steps in `docs/deploy-runbook.md`)
- [ ] Give the Sentry DSNs (backend, admin, mobile)
- [x] Replace `xlsx` in the admin: **exceljs** (40d38bc; the download is checked in a real browser by `admin/e2e/flows/export.spec.ts`, d5b86ca)
- [x] Decide on billing at launch: **hidden**, no paid plans. Off unless the admin is built with `NEXT_PUBLIC_BILLING_ENABLED=true` (50dd183, d5b86ca)
  - When billing is turned back on: `backend/src/staffsync/modules/billing/service.py` (~156-157) overwrites `seat_limit` with the Stripe quantity on the first subscription event. Decide this on purpose.
- [x] Seat limit at launch: new companies get 10000 and the admin shows a clear message on `PLAN_LIMIT` (a19c14a). Existing companies keep their old limit (usually 10): raise it by hand if one needs more
- [ ] Trial: nothing enforces the 30-day trial. `trial_ends_at` is set at sign-up and only reported; a company becomes read-only only through Stripe events. No action needed to launch; decide before selling plans
- [x] While billing is hidden, decide what to do with the help page "Plans, billing and trial" and the legal copy that mentions Stripe (both still shown) Done: hidden while billing is off (`feat/roadmap-codable`)
- [x] Decide on single sign-on at launch: **hidden**. Buttons are off unless the admin is built with `NEXT_PUBLIC_SSO_ENABLED=true` (50dd183)
- [x] Give the real Terms, Privacy and Status URLs: built (draft) at `/terms`, `/privacy` and `/status` (en and fr, placeholders), linked from sign-in, invite and sign-up; mobile settings and login link to `/terms` and `/privacy` (13b7017, d31201e, 3213e68) (browser check pending)
- [ ] Have a lawyer review /terms and /privacy and fill [Company legal name], [Registered address], [privacy contact email] and the sub-processors. Also review: the "agree to the Privacy Policy" wording (under GDPR you acknowledge a privacy notice, you don't agree to it); the firm commitments in the text (advance notice of sub-processor changes, advance notice of maintenance, a one-month reply); the governing law and courts placeholders; the Cameroon law citation
- [ ] Set PUBLIC_API_URL in prod (local-storage file links use it)
- [ ] Set EXPO_PUBLIC_WEB_URL for mobile builds
- [ ] Add the dashboard origin to CORS_ORIGINS in prod. The public /status page calls /health/ready from the browser, and without it shows "Couldn't reach StaffSync"

## Step 1: no fake data, no lost data (P0, I can do all of this)

Customers must never see demo data, and nothing they type may be silently lost.

### 1a. Demo data out of production

- [x] Remove or hide admin demo data in production builds: demo company deleted, stores start empty, company data cleared on switch and sign-out (c560510, 7184f30, 3e154f7, 04fb8ed) (browser check pending)
- [x] Static demo data (alerts, live feed, reports, users, audit) may still show next to real data: seeds deleted; invented leave and record trails removed, record drawer loads real detail (7184f30, 577c8cf, ac4a477, 6b0cc93) (browser check pending)
- [x] Still demo-only screens, wire or hide each: no screen reads demo data any more; failed loads show a lasting banner with Retry, edit forms stay locked until their data loads, managers see only what `/me` grants (c24019e, d897ef4, 8fc4f1e, 76c68c9, fdcdc53, 55c9615, e727ba6, 7184f30). SSO buttons on sign-in are hidden at launch (50dd183) (browser check pending)
- [x] Saved views and the "Paris late" default view are demo data; filters still offer demo branch codes: saved views removed, no demo branch codes left (daa68d1, 7184f30) (browser check pending)
- [x] Employee profile's leave tab and the employee workspace are still demo data: demo leave and employee seeds deleted (7184f30) (browser check pending)
- [x] Dashboard other-day figures are made up (`dayFactor`): already gone before this branch (27f438a)
- [x] Old demo page `/invite?state=` still exists: already gone before this branch, only `/invite/[token]` remains (27f438a)
- [x] Settings "Billing" and "Danger zone" cards are demo: billing card reads the real subscription and copes with none (7184f30) (browser check pending)

### 1b. Buttons that pretend to work (wire or hide)

- [x] Approving a non-flagged record does nothing on the server; add backend support or remove the action: the server already approves non-flagged records (27f438a); the toasts now use the server's processed count and say "Nothing to approve" at zero (6774a6c) (browser check pending)
- [x] Dashboard attention panel actions (clear flag, close missing check-out, remind, notify uncovered) change local state only: buttons are gated by the permissions the server checks, and toasts say what happened ("No one to remind", "No managers on this site to notify", "Accept check-in") (bb26aee) (browser check pending)
- [x] Live board "remind" bulk action is a toast; row "call" shows a made-up number: "remind" calls `POST /attendance/remind`; "call" removed (daa68d1) (browser check pending)
- [x] Alert call/message buttons are toasts: removed (daa68d1) (browser check pending)
- [x] Other toast-only controls removed: audit "open target", employee call/message/email, settings logo and profile photo upload, SSO "Test connection", sign-in "notify admin", invite decline/report/new-link, onboarding "save and continue later", SSO sign-up and logo picker, help menu, "book a call", "contact sales", setup-call link, add-record evidence upload, attendance saved views, branch-admin picker (daa68d1, 2a06af3, 888b31e) (browser check pending)
- [x] "Resend invitation" is only a toast (no endpoint): already real end to end, `POST /users/{id}/resend-invite`, test `test_resending_an_invitation_replaces_the_old_link` (27f438a)
- [x] "Notify the employee" switch in the leave drawer is not sent: switch removed; the server always notifies the employee in the app (in-app and push), and the drawer says so (25e43af) (browser check pending)
- [x] Sign-up wizard team-step CSV import imports nothing: CSV mode removed, a note points to the Employees import, and the invited count covers only people actually invited (bceda77) (browser check pending)
- [x] Leave attachment viewer is a mock (no admin download endpoint): the drawer lists real download links, shows an error when they fail and refreshes them every 4 min (bb26aee) (browser check pending)

### 1c. Edits that are silently lost or saved wrong

- [x] A failed background save reloads everything and drops other unsaved edits: stores roll back only the failed write (`store/optimistic.ts`), no full reload on failure; planner writes reload only when idle and stale reloads are discarded (9b12899, 942a192) (browser check pending)
- [x] Settings with no server field reset on reload (company address, date/time format, week start, overtime rules, "ignore missing check-out", payroll export, per-city holiday calendar, extra SMS roles); hide them. Webhook event "schedule published" is dropped: all removed; the SMS roles are stored, so they stay; auto check-out time shown only in auto mode (2af2c1c, 4766090) (browser check pending)
- [x] "Missing check-out: ignore" is saved as "flag for review": "ignore" option removed (2af2c1c) (browser check pending)
- [x] Profile "Edit details": email, phone, time zone don't persist: inputs removed, email and phone shown read-only from `/me` (2af2c1c) (browser check pending)
- [x] Not saved: site break minutes (branch holiday calendar and approval levels now saved: 2af2c1c, 4766090; branch admins picker removed: daa68d1): the site's default break is saved (`default_break_min`, 0–480, migration 0006) and pre-fills new schedules; the editor input is capped at 480 (55f6128, 5ee3181) (browser check pending)
- [x] Employee: PIN lost on edit; plan limit hardcoded 20; `access` always "employee": the one-time kiosk PIN is shown after create, and an edit that switches someone to no smartphone issues a badge and shows the PIN; access, scope, leave policy and starting balances removed from the editor (link to Users & roles, note about Adjust balance on the profile Leave tab) (4201cdf, 0f97d13); plan limit already read from the plan (`useSeatLimit`, 7184f30) (browser check pending)
- [x] Creating/editing leave types and allowances in Settings is still local: already saved to the server (`POST`/`PATCH`/`DELETE /leave/types`); no code change
- [x] A custom role's scope is not saved: scope picker removed from the role editor; scope is chosen per person when the role is assigned (bbaea4b, 0f97d13) (browser check pending)
- [x] Revoking removes the person's roles, so they vanish and "Restore" cannot work: revoked employee-users stay listed and restorable (`dashboard_revoked_at`, migration 0007); restore is refused over a live role (1434818, d2b2b6d) (browser check pending)
- [x] Custom role with "manage sites" but not "view employees": saving a site in the site editor sends an empty employee list and wipes that site's assignments (`site-editor.tsx` + `PUT /sites/{id}/employees`). No built-in role is affected; fix before custom roles ship: `PUT /sites/{id}/employees` needs `employees.view`, `PUT /sites/{id}/managers` needs `users.manage`, branch-scoped callers keep other branches' site links; the site editor hides and never sends lists it can't load, and maps staff by employee id. Tests in `backend/tests/test_site_members.py` (481643f, 479c60e, ab8def1) (browser check pending)
- [x] Site edits, saved-report create and leave decisions still reload with a plain loader after a successful write: a failed reload reports the save as failed, and retrying a saved-report create makes a duplicate. Route the reloads through `track(...)` like users/settings/leave types (d94edbf): reloads after site members, saved reports, leave, attendance proxy and sessions writes go through `track()`, the planner's through `plannerWrite` (40bc7c4) (browser check pending)
- [x] Custom role with "manage settings" but not "manage billing": Plans shows "Editing is off until this data loads" forever (buttons are correctly disabled; the message is wrong): Plans is read-only without `billing.manage` (40bc7c4) (browser check pending)
- [x] `loadBalances`, `loadLeaveDetail` and chat `loadConversations` don't drop results that land after a company switch (small impact; the other loaders do since d94edbf): all three use `staleCheck` (40bc7c4)
- [x] `POST /employees/{id}/invite` re-sends to already-active employees (no state check): active employees who set their own password get 409 `ALREADY_ACTIVE`, deactivated ones 409 `EMPLOYEE_DEACTIVATED`; one still on a temporary password gets a fresh one; the admin shows Resend invite only for invited employees (5679737) (browser check pending)
- [x] The branch_admin system role can no longer set site managers (`PUT /sites/{id}/managers` now needs `users.manage`): it needs only `sites.manage` again; any change to the list (removals too) is refused unless the caller holds every site-manager permission (403 `PRIVILEGE_ESCALATION`); a person being added must be a company member (400) and, if they hold no dashboard role, not deactivated (400), and their link may not widen their powers beyond the caller's; same rules on `POST /sites`. Branch admins pick managers from employees, by user id, and managers outside their picker (an Owner) are kept; people who can load users pick from active users and employees with an account, so an Owner can make a plain employee a manager (66e62c3, b74bfd2, 300e261, 5fdfb93, c0094de) (browser check pending)
- [x] A branch-scoped user who unticks another branch's employee in the site editor gets a silent no-op: staff whose home branch is outside the viewer's branches show ticked and locked (300e261) (browser check pending)
- [x] Mobile legal links swallow `openURL` failures: a failure shows a toast (0d428dc) (device check pending)
- [x] The root layout sends the `Legal` message namespace to every client page (~5–6 KB gz). Omit `Legal.terms`/`Legal.privacy` from the provider: omitted (0d428dc)
- [x] The Missing check-out card shows no buttons for viewers without `attendance.edit`: viewers get a "View" link (0d428dc) (browser check pending)
- [x] Employees CSV import drops the one-time kiosk PIN for people with no smartphone: the import shows the one-time PINs (0d428dc, f7b4b98) (browser check pending)
- [x] Changing a site manager's role in Users & roles deletes their site_manager role while their site links stay: role change or revoke is refused with 409 `MANAGES_SITES` unless the new role covers the site-manager powers or is site_manager (then scoped to their sites) (1434818, d2b2b6d) (browser check pending)
- [x] On an existing site, "Site updated" shows before the server accepts the change (optimistic PATCH); a refusal then reloads: the site editor waits for the server before updating the store and toasting (40bc7c4) (browser check pending)
- [x] Employee profile lists a draft (unpublished) schedule like a live one, and editing it says 'saved' although nobody gets shifts: drafts carry a badge and are published on save (40bc7c4) (browser check pending)
- [ ] Site managers linked before 2026-12-11 for people whose other role lacked the powers still have no powers; check before production (or re-seed). The check exists: `make report-site-manager-gaps` (read-only, 1434818); still to run against the production data
- [x] Creating a schedule with publish: a non-conflict publish failure after create leaves the modal open, and retrying creates a duplicate: create never throws after the create; it closes with "saved as a draft; publishing failed" (40bc7c4) (browser check pending)
- [x] After creating a site, a failed org reload still reports 'created': the created site goes into the store from the server's answer, no reload; other org reloads go through `track()` (40bc7c4) (browser check pending)

### 1d. Wrong business results

- [x] Publishing a schedule sends `confirm_conflicts: true`, so leave/holiday/overlap conflicts are published silently; show `/schedules/validate` results first: every publish (planner, New schedule form, employee profile) goes through the conflicts gate, one conflicts dialog in the app shell, "Publish anyway" confirms; the success toast and clearing of unsaved state come only after the server accepts, and the publish dialog's notify choice is sent (8f87188) (browser check pending)
- [x] Approved leave overlapping a draft shift is not applied when the schedule is published: publish already applied it (Session 2026-10-28); shifts created or reactivated afterwards (schedule update, restore, nightly extension) now start `on_leave` too, re-checking only current and future shifts (d07b262, f01428e)
- [x] Backend: site-manager role is skipped for users who already have another role: a person whose other role doesn't include the site-manager powers is now refused with 409 `HAS_OTHER_ROLE` instead of being linked without powers (66e62c3)
- [x] Attendance, live board, alerts and dashboard use a day-of-month model: breaks across month ends (first day of each month): site-local ISO dates over a rolling 31-day window (`lib/dates.ts`), midnight rollover, dashboard picker across months, alert labels from `created_at` in the site zone (b8d522c, 6a116f3, ee62e6d, 48c271c) (browser check pending)
- [x] Fixed demo dates left: attendance filters use `DEMO_TODAY`, the add-record dialog limits its date to 1–15 Oct 2026, custom-range labels and the export date are built in October 2026, and a record's date is built from the current month: attendance, dashboard and alerts use real ISO dates (b8d522c, 48c271c); employee profile, site history, users, top bar, onboarding and leave too, and `DEMO_*` is deleted (a291f68) (browser check pending)

## Step 2: deployable (P0/P1 infrastructure)

- [ ] Production domain setup: CORS and login cookie need admin and API on the same site
- [ ] Object storage (R2/S3) configured: without it selfie and proxy-photo uploads are skipped and the server stores a placeholder
- [ ] Worker runs in production next to the API (`make worker` locally; pushes, webhooks, reminders, reports, retention all depend on it). Code ready: image `ROLE=worker` with an `arq --check` healthcheck, `deploy/compose.prod.example.yml`; needs you: deploy it
- [ ] Set `FORWARDED_ALLOW_IPS` to the load balancer address. Code ready: documented in `backend/.env.example` and `docs/deploy-runbook.md`; needs you: the proxy's address
- [x] Security: backend `branches/service.py` accepted any `holiday_calendar_id` without checking that it belongs to the company; now refused (c986438)
- [ ] Sentry in backend, admin and mobile (after DSNs). Code ready: API + worker, `@sentry/nextjs`, `@sentry/react-native`, all off without a DSN; local GlitchTip via `make dev` + `make sentry-bootstrap`; needs you: real DSNs and a dev-client rebuild
- [ ] `eas.json` with dev / preview / production profiles (after the managed vs bare decision). Code ready: `mobile/eas.json`; needs you: `eas init`
- [ ] Staging environment, deploy and rollback runbook. Code ready: `docs/deploy-runbook.md`; needs you: the staging environment
- [ ] Database backups with a tested restore. Code ready: `scripts/db-backup.sh`, `scripts/db-restore.sh`, `make backup-restore-test` passes locally; needs you: scheduled dumps of the production DB, off-site

## Step 3: verified end to end

- [ ] Re-seed the database first (`make reset && make seed`): earlier runs left check-ins, leave requests, a balance adjustment, and Amina bound to device `e2e-device-0001`
- [ ] Test on real devices (1 iOS, 1 Android) and in a browser: sign-in, check-in, offline queue, selfie upload, push, token refresh (needs you). Now covered by `make e2e-admin` (browser sign-in, invite mail, attendance, schedules, settings) and `make e2e-mobile` (iOS simulator sign-in, setup, check-in, leave); a real Android device, offline queue, selfie and push still need you
- [x] Verify the `UNSCHEDULED` error on mobile; unknown sync errors become a generic validation error. Done 2026-12-26
- [x] Exercise flag review (`reviewFlag`) with a real flagged record. Done 2026-12-26
- [x] Test WebSocket reconnect/backoff and the paused state in a browser. Done 2026-12-26
- [x] Verify whether deactivated sites appear in `GET /sites`. Done 2026-12-26

### Bugs found by the e2e runs (see `admin/e2e/README.md` and `mobile/.maestro/README.md`)

Full e2e run on the branch passed 2026-12-12 (12/12 Maestro flows, 34 Playwright tests).

Admin (Playwright):
- [x] Choosing a workspace (`POST /auth/select-company`) revoked the refresh family but set no cookie, so the next full page load signed the user out (a75c0d9; backend test and Playwright)
- [x] The status page always said "Having problems": it probed `<origin>/health/ready`, the API serves `/api/v1/health/ready` (a75c0d9; Playwright)
- [x] The settings time zone list had no Africa zones; the Douala company showed "Europe/Paris" (ed6481f; Playwright)
- [x] Attendance employee IDs were made up (`employeeCode`, `EMP-0156`) instead of the employee number (ed6481f; Playwright. The line is empty if attendance loads before the employee list)
- [x] Password length: admin forms accepted 8 characters, the API requires 10 (a75c0d9; unit test and Playwright for invite; the reset page has no e2e)
- [x] The dashboard Punctuality card showed "NaN%" when nobody had checked in (ed6481f; unit test and Playwright)
- [x] The invitation screen showed the site-manager perks and subtitle whatever role was invited (ed6481f; backend test and Playwright)
Mobile (Maestro):
- [x] Sign-in: the keyboard hides the password field behind the Continue button (022d2a3; confirmed by 01-sign-in on the simulator)
- [x] Duplicate attendance records for one shift (an `absent` record plus the check-in's `late` one); Home keeps showing "Check in" (06fe9ae and its review follow-up; backend tests and the Maestro history assertion in 03-check-in)
- [x] The manager Site roster shows a raw ISO timestamp ("In 2026-12-11T16:43:45.249916Z") (3bf2b50; jest test of the roster screen; Maestro assertion in 12-manager)
- [x] The new-leave screen sends GET `/me/leave/requests/` (no `enabled`), which redirects, loses the auth header and loops on token refresh (3bf2b50)
- [x] The country picker showed ISO codes and its search did not filter (95fec7f, 022d2a3; jest test)
- [x] Missing accessible names: radio cards, and the roster "+" button is labelled "Manager" (3bf2b50; jest tests for the radio cards and the "+" button)
- [ ] The "Save Password?" sheet after sign-in can take the last OTP digit. Finding: the `textContentType`/`autoComplete` hints were already there; this is iOS behaviour with no cheap fix (no code change)
- [x] Leave balance: a request dated next year is booked on next year's balance, but the screens only asked for the current year, so it showed "0 pending" and the wrong remaining days (9df446c: a "next year" line on the mobile and admin balance views, jest and unit tests; not yet seen on a device or in a browser; "of 1 days left" for unpaid leave was hidden in 3bf2b50, no automated test)
- [x] TIME_TAMPERED on check-in: the likely cause is that the GPS fix time taken when the screen opened was sent at submit, so waiting over 5 minutes would flag it (3bf2b50 takes a new fix after 60 s; the original simulator flag was not reproduced, and this has not been seen on a real phone)
- [x] `login-screen.tsx` mapped every unknown error to "Enter a valid phone number or email"; network and server errors now say so (95fec7f; jest test)
- [x] A stale sign-in error stayed after switching Phone/Email or choosing a country (6e95aa6; jest test)
- [x] New leave: unpaid leave could not be submitted, a refused preview (e.g. a request crossing the year) gave no reason, and editing a pending request counted its own days against it (3080d44; jest tests, not yet seen on a device)
Backend:
- [x] `branch_admin` grants bypassed the `_cannot_exceed` / HAS_OTHER_ROLE guards (fad8b32; backend tests)
- [x] Holiday readers and soft-deleted holidays: not reproducible, the global filter in `core/db.py` already hides deleted rows. An explicit filter was added anyway (fad8b32; backend test)

### Found while fixing

- [x] Mobile New leave: preview warnings show against the real API; an overlapping request is blocked (`feat/roadmap-codable`; jest, not seen on a device)
- [x] Editing a `changes_requested` leave request is no longer blocked by its own days (backend and jest tests)
- [x] The unpaid leave type card no longer says "0 days left" (jest)
- [x] A failed leave submit or update shows a message on the review step (jest)
- [x] Manager proxy check-in with no GPS fix says so instead of "outside the site". The missing `catch` reported earlier could not be reached: confirm needs a fix (jest)
- [x] Mobile offline check-in always ended on "location failed", because two server calls were required to locate (jest, not tried on a phone)
- [x] Today's live board and attendance list left out check-ins without a shift (backend and Playwright tests)
- [x] An "unscheduled" flag could not be approved from the record drawer, and an approved flag asked again after a reload (Playwright)
- [x] Live board: "Resume" did not reload what arrived while paused (Playwright)
- [x] A "not scheduled" answer at check-in showed a generic error on mobile (jest)
- [x] Terms and Privacy mention billing and Stripe only when billing is on (unit and Playwright tests)
- [x] "Add manual record" lists every employee at your sites, with or without a shift today (Playwright, `fix/manual-record-employees`)
- [x] Admin e2e: attendance, dates and export specs fail when run after 17:00 Africa/Douala (no seeded shift for the day) Fixed: the seed script adds today's shifts itself
- [x] Push notification titles are not translated. Fixed: title and body use the recipient's language, and the app now saves it. Real push delivery not tried
- [ ] An offline proxy check carries no offline marker, so only the app (not the server) applies "allow offline" to it

### Found in the 2026-12-25 analysis (details: `docs/ROADMAP.md`)

- [x] Auto check-out: the worker now closes forgotten check-outs at the scheduled shift end (from the configured time, shifts of the last 2 days only), raises a missing check-out alert, and the employee's own late check-out still replaces it; the admin no longer invents one (`fix/auto-checkout`; browser check pending; needs `make worker`)
- [x] "Block mock location" now refuses spoofed check-ins and check-outs, offline sync and manager proxy checks included (`MOCK_LOCATION_BLOCKED`); off still records and flags (`fix/block-mock-location`; device check pending)
- [x] "Allow offline" is enforced per site; the company value is the default for new sites (`feat/roadmap-codable`; device check pending)
- [x] Notification settings are used: roles and in-app, push, e-mail channels; SMS hidden (`feat/roadmap-codable`; real delivery not tried)
- [x] No error / not-found pages in the admin, no custom crash screen on mobile. Done: admin error and not-found pages, mobile crash screen. Crash screen not seen on a phone
- [x] Rate limits cover sign-in routes only. Done: 300 requests a minute per signed-in user (`USER_RATE_LIMIT_PER_MINUTE`)
- [x] Mobile tests no longer time out on a cold cache: the first render of a file compiles React Native components (7–10 s), so Jest `testTimeout` is 30 s (`fix/flaky-mobile-tests`)
- [x] README points to three spec files deleted in e66f452. Done: links removed
- [ ] App review needs a demo account and a site the reviewer can check in to
- [ ] Add over-the-air updates (`expo-updates`) before the first store build

## Step 4: app stores (needed to publish the mobile app)

- [ ] Justify or remove the mobile calendar permission
- [ ] iOS privacy manifest, Play data-safety answers, privacy policy, data-retention doc, store assets
- [ ] Store privacy-policy URL = <dashboard>/privacy
- [ ] iOS App Attest, or a written risk acceptance

**Launch here.** Everything below can follow after the first customers.

## Step 5: after launch, features and polish

### Employees, sites and branches

- [ ] Employee CSV import, badge and PIN wired in the admin
- [ ] Issuing a badge switches the employee to "no smartphone" mode (no invitation possible until reverted)
- [ ] Employee attendance rate shows 0; "invited" status not read from the API
- [ ] Branch admins appear as "admin" in the workspace picker
- [ ] Employee documents (contracts, IDs) have no backend
- [ ] Employee profile overview (`overview-tabs.tsx`): the upcoming card covers the current month only and shows a hard-coded 08:00–16:00
- [ ] A shared schedule can't be edited from one person's profile; device tab has no login history (server keeps none)
- [ ] Site detail: map positions are approximate, "arrival time" is a monthly average (managers are now held by user id, so any listed manager can be removed: 300e261)
- [ ] Sites page headcounts are filled once at sign-in and go stale
- [ ] Give dashboard access from the employee profile
- [ ] Switching an employee to no smartphone always issues a new kiosk PIN (the admin can't see whether one already exists); an older PIN stops working
- [ ] `ss_auth` cookie is only a presence marker; the real auth check is client-side (the API checks every call, so this is cosmetic)
- [ ] An active employee still on a temporary password can only be re-invited through the API (the admin can't see `must_change_password`)
- [ ] The admin's site-manager permission list is a hand copy of the backend's; keep them in step
- [ ] Sites list filter by manager still matches by name
- [ ] A manager refusal for missing permissions can't name the person (the 403 carries no user id)
- [ ] Security pass: a branch-scoped user with sites.manage can add/remove any company member as a site manager to confirm membership and read their name/phone (audited)
- [ ] A deactivated user who still holds dashboard roles is not caught by the site-manager deactivated check
- [ ] Employees list shows Resend invite for invited employees with no smartphone (the server answers NO_SMARTPHONE); the profile hides it

### Sign-in, users and roles

- [ ] Wizard plan step only records the choice; the wizard can't resume if the browser is closed halfway
- [ ] Sign-in form counts attempts in the browser (display only; the server enforces the real lockout)
- [ ] Invited person's name comes from the email address
- [ ] Some server permissions (e.g. "recommend leave") are hidden in the role editor
- [ ] Built-in "Employee" role is hidden from the dashboard
- [ ] "Roles preview" stays client-side (server preview endpoint unused)
- [ ] Backup codes can't be regenerated without turning 2FA off and on
- [ ] Invite and restore can still grant a company-scoped site_manager role (only role changes are scoped to the person's sites)
- [ ] `update_role` can still strand site managers in cases the 409 `MANAGES_SITES` does not cover; `make report-site-manager-gaps` lists them

### Billing and settings

- [ ] Plan names/prices/features are the admin's own copy; monthly vs yearly not read back (after Stripe is set up)
- [ ] Sync delay and accuracy limits must be whole numbers the server accepts (errors show as a toast)

### Leave

- [ ] Approval stage is inferred; "stage date" and "cancelled on" not available
- [ ] No holiday calendar in the demo DB; leave inbox limited to the latest 200 requests
- [ ] Half days: only the start half is shown
- [ ] No live updates for leave: a request approved elsewhere shows only after reload
- [ ] Per-employee leave policies and starting balances
- [ ] Leave carry-over and accrual have no backend logic
- [ ] No restore UI for deleted leave types
- [ ] Leave type names are not separate in EN/FR (one name is written to both)

### Schedules

- [ ] The planner's anchor and the leave calendar open on the day known at mount (UTC until settings load); the Today button follows the zone
- [ ] Overnight shifts are cut at midnight; resizing them is ignored
- [ ] A shift cannot be unassigned; employee groups don't exist on the server
- [ ] Planner loads one fixed window; no live updates for schedules
- [ ] Planner identifies people by name (two employees with the same name get confused)
- [ ] Schedule form break pre-fill is computed when the form opens; if sites load later it stays at 30 (minor)
- [ ] One-off (intervention) schedules send the site's default break with no break field on screen; pay deducts it
- [ ] Clearing a break field saves 0 rather than 'no default'
- [ ] One-off (intervention) shifts that start on leave through a schedule update raise no 'uncovered intervention' alert
- [ ] After 'Publish anyway' from an employee's profile, the profile's schedule list isn't refreshed; the toast is generic (no 'N notified')

### Dashboard, live board and attendance

- [ ] Trend chart only shows days with data; "vs yesterday" changes are flat
- [ ] Past days cover a rolling 31 days only (today and the 30 before); unrecorded absences undercount "expected"
- [ ] Attendance page covers a rolling 31 days only (earlier days are not reachable); export uses loaded rows only
- [ ] Live board clock uses the first site's time zone for every site
- [ ] Proxy check-ins from the dashboard show as "admin", not "proxy"
- [ ] Job titles mapped best-effort (default "site technician")
- [x] Record notes and edit history only show for the current session: now read from `GET /attendance/{id}` (ac4a477, 6b0cc93) (browser check pending)
- [ ] Dashboard uses the company zone's today for every site (attendance uses each site's)
- [x] "Add record" only lists employees with a shift today (the evidence upload, which never reached the server, was removed: daa68d1) Fixed (`fix/manual-record-employees`)

### Alerts

- [ ] Escalation targets need the users permission (Escalate hidden otherwise)
- [ ] Reject has one server outcome ("absent" vs "invalid" kept locally); "resolved by" not returned
- [ ] List shows distance wording only after opening detail; history empty; selfies not displayed; map pin bearing is made up
- [ ] Uncovered-intervention alerts have no title/slot text
- [ ] The alerts date filter goes stale after midnight until the page reloads

### Reports and audit

- [ ] "Leave" report type removed (server has no leave report)
- [ ] Dates still built in the browser's zone (not the company's or site's): `features/audit/audit-screen.tsx`, `features/reports/model.ts`, `store/plans.ts`
- [ ] Audit log has no per-site data (filters removed, scope always "Company", "open target" removed: daa68d1); actor devices come from the user agent

### Removed for launch, build later

- [ ] Non-admin "all my sites" combined view for managers with several branches or sites
- [ ] Show the extra sites a branch manager directly manages outside their branches
- [ ] Logo upload
- [ ] Profile photo upload
- [ ] Contact links (call, message, email) on employees, alerts and the live board
- [ ] Attendance saved views
- [ ] Branch admins
- [ ] Company address, date/time format and week start settings (need backend fields)
- [ ] Overtime rules, and showing the stored overtime threshold
- [ ] Payroll export
- [ ] SSO setup
- [ ] Help menu
- [ ] SSO sign-up in onboarding
- [ ] A screen to create holiday calendars
- [x] Backend routing that actually uses the notification matrix. Done (`feat/roadmap-codable`)
- [ ] "Book a setup call" and "contact sales", once there is a real destination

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
- [x] Dependency vulnerabilities: Next upgraded (f4ced8d), admin (0472883), mobile (47a00a5), backend 0 known (cfb35aa); the last one, `xlsx`, was replaced by exceljs (40d38bc)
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
