# StaffSync integration status

Living tracker for linking **backend** (FastAPI), **admin** (Next.js) and **mobile** (Expo) end to end.
Plan: `~/.claude/plans/study-the-admin-peppy-wadler.md`. Update this file whenever a gap is found, fixed or a step finishes.

Legend: `[x]` done · `[ ]` open · **NEW** = found after the first write-up.

## 1. Progress by phase

| Phase | Scope | State |
| --- | --- | --- |
| 0 | Dev environment + seed (`make seed`, `backend/scripts/seed_dev.py`) | Done |
| 1 | Mobile HTTP layer: client, auth, profile, schedule, attendance, leave, notifications, manager | Done in code, **not run on a device** |
| 2 | Admin sign-in, session restore, `/me`, workspace picker, sign-out | Done in code, **not tested in a browser** |
| 3a | Admin: branches, sites, employees on the API | Done in code, API calls verified with curl |
| 3b | Admin: attendance, live board, alerts, dashboard | **Done in code** (not tested in a browser): live board, attendance page, alerts page and dashboard (KPIs, map, trend, methods, punctuality, activity, attention panel) on the API. Leave-related dashboard parts wait for phase 3c |
| 3c | Admin: schedules and leave | **Done in code** (API calls verified with curl; not tested in a browser) |
| 3d | Admin: settings, users and roles, reports, audit, billing, employee profile | **In progress**: settings, users & roles, reports, audit log, billing/plans and my-profile done and verified with curl; sign-in extras (two-factor code step, forgot/reset password, invitation page) and the sign-up wizard done and verified with curl; employee profile and site detail done; CSV import still to do |
| 4 | Realtime (WebSocket) on the admin live board | Done in code; push verified with a Python client against the live API; **not tested in a browser**. Mobile manager roster on WebSocket too |
| 5 | Cleanup: remove mocks, docs, one-command dev script | Not started |

## 2. Open gaps

### Blockers for real-device testing
- [x] Demo DB fake device bindings removed: DB wiped and re-seeded (no device registered for anyone).
- [x] Test data (leave request, check-in) removed by the re-seed.
- [x] Seed re-run from scratch after the role fix; completes cleanly. Verified: Karim logs in as `site_manager` and sees his site.
- [ ] **NEW** Nothing has been run on a simulator/phone (mobile) or in a browser (admin).

### Backend
- [x] Tests added for the site-manager role grant/removal and branch archive/restore.
- [x] (resolved on `feat/publish-gate-and-site-managers`: 66e62c3, refused with 409 `HAS_OTHER_ROLE` when the other role lacks the site-manager powers) **NEW** `_sync_manager_role` skips users who already have any other role row, so such a user never gets site-manager.
- [x] Pre-existing failing i18n test fixed (Admin test helper now merges per-call headers). Full backend suite green.
- [x] E-mail (SMTP), SMS (Twilio / Africa's Talking) and push (Expo) providers are built and switch on from `backend/.env`; without credentials they only log (OTP and verify codes appear in the server log). Request shapes are tested with faked providers; **not tried against a real account**.
- [x] Built: Google Play Integrity verification (needs keys), Google/Microsoft SSO (needs keys), report PDFs, scheduled report e-mails, company data export, employee erasure endpoint. Still open: iOS App Attest verification, billing needs Stripe keys, selfie retention cleanup deletes the database references but not yet the stored files.
- [x] Uploads are really stored: Cloudflare R2 when `R2_BUCKET` is set, otherwise on local disk (`LOCAL_STORAGE_DIR`) behind signed URLs.
- [x] `Backend API.md` / `Mobile App.md` compared with the OpenAPI schema; appendices added (only `POST /employees/{id}/erase` is documented but not built).
- [ ] **NEW** CORS allows only `http://localhost:3000`; refresh cookie is `SameSite=Strict`, so admin and API must share a site in production.
- [x] Site managers get the `site_manager` role scoped to their sites (fixed).
- [x] Archived branches can be restored (fixed).

### Mobile
- [ ] Offline queue, selfie upload and token refresh untested on a device.
- [x] Leave and correction attachments upload (done).
- [ ] Dev selfie/proxy-photo uploads are skipped (no object store); server gets a placeholder key.
- [x] Left as is: geofences arrive as polygons (cosmetic; the server decides pass/fail on the exact circle).
- [x] Manager notes now show on the roster (falls back to today's employee note).
- [~] Push token: now sent on every signed-in launch/reconnect and on rotation, cleared on sign-out (`DELETE /devices/me/push-token`). Blocked: no EAS projectId in app.json, so no token is issued until `eas init`.
- [x] 426 force-update: client flags it and the root layout shows a blocking update screen (EN/FR).
- [x] Proxy checks keep one `client_event_id` per attempt; queued replays use the queue id.
- [ ] **NEW** `UNSCHEDULED` error mapping unverified; unknown sync errors become a generic validation error.
- [x] Badge scan of an unscheduled employee shows "not scheduled at this site" instead of a blank time.
- [x] Not an issue: mobile users always have a smartphone, and web-only admins have no employee record so never reach the app.
- [x] `mobile/.env` is now gitignored.

### Admin
- [x] MFA sign-in code step exists (`mfa-step.tsx`).
- [x] (resolved on `feat/admin-no-demo-data`: 7184f30, 3e154f7, 04fb8ed, c24019e, 76c68c9, e727ba6) Still demo-only: SSO buttons, forgot password, sign-up/onboarding, invite page, profile (password/2FA/sessions), settings, plans/billing, users and roles, audit, reports, alerts, dashboard, live, attendance, schedules, leave. No screen reads demo data now; sign-in SSO buttons wait on the SSO decision. (browser check pending)
- [x] Site editor sends real manager user ids and assigned employees (`PUT /sites/{id}/managers|employees`).
- [x] Site headcounts now come from `GET /attendance/live` counters (best effort; stays 0 without attendance permission).
- [ ] CSV employee import, badge and PIN not wired.
- [x] (resolved on `feat/admin-no-demo-data`: 7184f30, 3e154f7, 577c8cf, ac4a477, 6b0cc93) Static demo data (alerts, live feed, reports, users, audit) may still show next to real data. Seeds deleted, stores start empty. (browser check pending)
- [ ] **NEW** Branch admins appear as "admin" in the workspace picker (login brief does not distinguish them).
- [x] Login lockout: the server enforces it (5 failures lock 15 min, ACCOUNT_LOCKED); the admin counter is only a UX hint and also shows the server's lock.
- [ ] **NEW** Employee `access` always "employee", attendance rate 0, plan limit hardcoded 20, "invited"/resend invite never calls the API, PIN lost on edit.
- [ ] **NEW** Not saved: site break minutes. (Branch holiday calendar and approval levels now saved: 2af2c1c, 4766090; branch admins picker removed: daa68d1.)
- [x] Employee list pages through everything; branch retirement and alert lists now too (only the first 200 were moved/shown).
- [x] Employee, site and attendance edits send `If-Match`; a stale save is refused (409), the screen reloads and shows the server message. Live-board (today) rows have no version, so those edits are unchecked.
- [x] (resolved on `feat/close-1c-1d`: 9b12899, 942a192, only the failed write is rolled back (browser check pending)) **NEW** A failed background save reloads everything, dropping other unsaved edits.
- [ ] **NEW** Unverified: whether deactivated sites appear in `GET /sites`.
- [ ] `ss_auth` cookie is only a presence marker for `proxy.ts`; the real check is the client gate.

### Realtime findings
- [x] **NEW (backend bug, fixed)** The ARQ worker registered all six jobs under one name (`_job.<locals>.run`), so only the retention job ever ran: the outbox relay never published live events, webhooks never sent, absences and missing check-outs were never detected. Fixed in `workers/settings.py` with a regression test.
- [ ] **NEW** Live pushes need the worker running (`make worker` in `backend`); `make dev` starts only the API. Relay runs every 5 s, so a push arrives up to ~5 s after the action.
- [x] Mobile manager roster, summary and leave inbox refresh from the WebSocket (`mobile/src/data/http/realtime.ts`, `useManagerLive`); 9 s polling only while the socket is down. Verified with a manager token: only his own site's events arrive. Not run on a device.
- [ ] **NEW** The WebSocket only reloads today's board; leave pushes (`type: "leave"`) are received but ignored until the leave module is wired.
- [ ] **NEW** WebSocket reconnect/backoff and the paused state were not exercised in a browser.
- [ ] **NEW** The e2e runs left more test data (several employees checked in/out today, Amina's device bound). Re-seed before real-phone testing.

### Employee profile and site detail findings
- [x] Employee profile (`services/employee-profile.ts`): month attendance, device (and reset), activity log, notes, leave balances/history/adjustment, weekly schedules (add/edit/remove for single-person schedules), upcoming interventions from the planner, new badge with one-time PIN and QR, resend invitation. The fake generated data (attendance, devices, leave history, documents, seeded notes) is gone, and the profile uses the real calendar instead of October 2026. Verified with curl: month, device, activity, notes, badge, schedules, device reset.
- [x] Site detail: today's roster, history, weekly schedule and the four stat cards come from real records and planner shifts; assigning/removing employees (`PUT /sites/{id}/employees`) and site managers (`PUT /sites/{id}/managers`) now save to the server, and the proxy check-in on the roster is a real proxy check-in.
- [ ] **NEW** Employee documents (contracts, IDs...) have no backend; the tab says so and offers no upload.
- [ ] **NEW** A schedule shared by several people can't be edited from one person's profile (it points to the planner); the "login history" list on the device tab is gone (the server keeps none).
- [ ] **NEW** Site detail: the map shows people around the site at a fixed distance (their real positions aren't in the board data); the site "arrival time" is the average check-in over the loaded month. (Managers without a dashboard account couldn't be removed: fixed on `feat/publish-gate-and-site-managers`, managers are held by user id, 300e261.)
- [ ] **NEW** Issuing a badge switches an employee to "no smartphone" mode on the server (invitation no longer possible until they are given a phone again).

### Sign-in, invitation and sign-up findings
- [x] Sign-in: the two-factor code step (with "trust this device"), "Forgot password" emails a reset link, and a new `/reset-password` page sets the new password; a new `/invite/[token]` page shows the real invitation (company, inviter, role, email), expired and already-used links, and accepting signs the person in. Verified with curl: 2FA login with a real code, wrong code, invitation preview/accept/accept-again, forgot + reset.
- [x] Sign-up wizard (`services/onboarding.ts`): each step saves on the server (account → email code → company → first branch → first site with its geofence → opening hours and grace period → team → finish). Team members become employees (invited by SMS/email) or dashboard users for manager roles, and get a published "Default hours" schedule. Verified by replaying the wizard's exact requests.
- [x] **Backend bug found and fixed:** signing up with a phone number that another account already has returned a 500; it now answers `409 PHONE_TAKEN` (with a test and a French message).
- [x] Removed demo rules from the wizard: personal email addresses (Gmail...) are no longer rejected, `000000` is no longer always "wrong", and the password rule is 10 characters like the server.
- [ ] **NEW** Single sign-on (Google/Microsoft) buttons on sign-in, sign-up and the invitation page show "not available yet" (the server has none configured).
- [ ] **NEW** CSV import in the wizard's team step doesn't import anything (the file isn't kept); use Employees → Import once the workspace is open. (The old demo page at `/invite?state=` is gone: 27f438a.)
- [ ] **NEW** The wizard's plan step only records the choice; the 30-day trial starts automatically and checkout happens later in Settings → Plans. The wizard can't resume if the browser is closed halfway (the progress is in memory; the account itself exists, so signing in continues).
- [ ] **NEW** The sign-in form's lockout display still counts attempts in the browser; the server's own lockout is reported as "locked".

### Reports, audit, billing and profile findings
- [x] Reports (`services/reports.ts`): the numbers come from `POST /reports/preview` (columns are the server's: records, hours, overtime, late count/minutes, absences, flags, proxy); saved reports and their schedule are stored on the server; date presets (this month, last month, 7 days, last quarter) are computed from today. Backend: the report definition now also takes `branch_ids`, `employee_ids` and `range_key` (with a test). CSV/Excel/PDF export still happens in the browser from the loaded rows.
- [ ] **NEW** The "Leave" report type is gone (the server has no leave report); the leave screens have their own calendar and balances.
- [x] Scheduled report emails are sent: worker cron `reports` runs `run_due` every hour at :10 (checked 2026-12-10). The "next delivery" date is still only computed in the browser.
- [x] Audit log (`services/audit.ts`): real entries from `GET /audit-logs` (date range on the server, up to 500 newest entries; actor, action and type filtered in the browser). Server actions are grouped into the screen's categories; ones without a category show their own text.
- [ ] **NEW** The audit log has no per-site data, so the branch and site filters were removed, "scope" always reads "Company", and the "open target" link was removed (daa68d1). Different actors' "devices" are derived from the browser's user agent.
- [x] Billing/plans: subscription, trial end, seat usage and seat limits come from `GET /billing` and `/billing/plans`; "change plan" starts a Stripe checkout, "Manage payment" opens the Stripe portal, invoices come from Stripe; the fake card form is gone; "Export data" and "Delete company" call the server (the export is only queued, see backend stubs).
- [ ] **NEW** Billing needs Stripe keys and prices. Without them the screens say billing isn't set up (verified: checkout answers `PRICE_NOT_CONFIGURED`, portal/invoices `BILLING_NOT_CONFIGURED`). The plan cards' names/prices/features are still the admin's own copy; only seat limits come from the server (UI "Business" = server "growth", "Enterprise" = "scale"). Yearly vs monthly is not read back from the server.
- [x] My profile (`services/profile.ts`): name and language save to the server; password change (wrong current password is reported); two-factor setup with a real QR/secret, code check and one-time backup codes, turning it off with the password; active sessions list and sign-out; notification choices are saved and read back (backend: `/me` now returns `notification_prefs`). Verified with curl including a real TOTP code.
- [ ] **NEW** (fixed on `feat/admin-no-demo-data`: 2af2c1c, inputs removed (browser check pending)) Email, phone and time zone in "Edit details" don't persist (no server field on `/me`). Still open: backup codes can't be regenerated without turning two-factor off and on again.

### Users & roles findings
- [x] Users & roles on the API (`services/users.ts`): roles (create/edit/delete custom roles, built-in roles read-only), dashboard users (invite, change role and scope, revoke). Verified with curl, including the permission round trip and that system roles can't be deleted.
- [x] **Permission model aligned (behaviour change):** the role editor's matrix now only offers what the server can grant (e.g. attendance view/edit, employees view/edit, leave view/approve, users & roles "edit"); "create/delete" are part of "edit". The mapping lives in `lib/access-catalog.ts` (`BACKEND_PERMS`). The admin's page and button gating now comes from the real permission list in `/me` (`permissionsFromBackend`), not from a role label, so e.g. an HR/Viewer sees only what they may use.
- [x] (resolved on `feat/close-1c-1d`: 1434818, d2b2b6d, revoked employee-users stay listed and restorable (browser check pending)) **NEW** Revoking removes the person's roles, so they disappear from the users list instead of showing as "revoked", and "Restore" cannot work (it reports that the person must be invited again).
- [x] (already real: `POST /users/{id}/resend-invite`, test `test_resending_an_invitation_replaces_the_old_link`, 27f438a) **NEW** "Resend invitation" is still only a toast (no endpoint); invitation emails are console-only in dev. The invited person's name is derived from the email address.
- [ ] **NEW** A custom role has no stored scope: the scope picked in the role editor is not saved, scope is chosen per assignment. Server permissions with no counterpart in the editor (e.g. "recommend leave") are hidden.
- [ ] **NEW** The built-in "Employee" role is hidden from the dashboard; the old demo roles (HR manager, payroll...) are gone with the demo data.
- [ ] **NEW** "Roles preview" in the editor stays client-side (the server's preview endpoint isn't used).

### Settings findings
- [x] Settings on the API (`services/settings.ts`): company name/timezone/language, attendance rules (grace, early leave, auto check-out, GPS accuracy, block mock location, default selfie/QR, offline, max sync delay), approval levels, notification rules, leave types (create/edit/delete), API keys (secret shown once), webhooks (create/enable/delete). Changes apply immediately and roll back with a toast if the server refuses. The client's late/early rules now use the server's grace period instead of a local default.
- [x] Verified against a scratch API: company, attendance, leave policy and notification PATCHes, leave type create/edit/delete, API key create/revoke, webhook create/toggle/delete all succeeded with the exact bodies the admin sends.
- [x] (resolved on `feat/admin-no-demo-data`: 2af2c1c, 4766090, fields removed; post-launch items in the checklist (browser check pending)) No server field for: company address, date/time format, week start, overtime rules, "ignore missing check-out", payroll export, SSO, holiday calendar per city, or the SMS-channel roles beyond the five listed; those stay local and reset on reload. The webhook event "schedule published" has no server event and is dropped.
- [ ] **NEW** Server rules that differ from the screen: "Missing check-out: ignore" is saved as "flag for review" (fixed on `feat/admin-no-demo-data`: option removed, 2af2c1c (browser check pending)); still open: the max sync delay and accuracy limits must be whole numbers within what the server accepts (errors show as a toast).
- [x] (resolved on `feat/admin-no-demo-data`: 7184f30 (browser check pending)) The Settings "Billing" and "Danger zone" cards are still demo (billing and company deletion are not wired).

### Leave findings
- [x] Leave on the API (`services/leave.ts`): requests inbox (all statuses), approve / reject / request changes / cancel approved (single and bulk), approval trail and rejection reason (loaded when a request is opened), real "shifts affected" from the coverage endpoint, balances per employee/type/year with adjustments, leave types, public holidays. Approved leave and holidays now feed the planner's conflict checks. Verified with curl: approve, reject (comment in timeline), request changes, bulk, cancel, adjust.
- [ ] **NEW** Leave types and the allowances in Settings are read from the server, but creating/editing them in Settings is still local (settings module not wired).
- [ ] **NEW** The "notify the employee" switch in the leave drawer is not sent anywhere (the server decides).
- [x] (resolved on `feat/legal-status-and-1b`: bb26aee, links show an error and refresh every 4 min (browser check pending)) **NEW** Attachments: the drawer's document viewer is still a mock; there is no admin endpoint to fetch a presigned download for a leave attachment.
- [ ] **NEW** The approval stage shown ("awaiting site manager" vs "HR") is inferred from status and levels; "stage date" and "cancelled on" are not available from the list endpoint.
- [ ] **NEW** The demo DB has no holiday calendar, so no holidays show. Balances are loaded for this year and next, and per year when you browse the balances view. The inbox is limited to the latest 200 requests.
- [ ] **NEW** Half days: only the start half (morning/afternoon) is shown.
- [x] (resolved on `feat/admin-no-demo-data`: demo seeds deleted, 7184f30 (browser check pending)) The employee profile's leave tab and the employee workspace are still demo data.
- [ ] **NEW** Planner leave conflicts use a module-level calendar rebuilt when leave changes; fine for display, but a request approved elsewhere shows only after the next reload (no live push for leave yet; the WebSocket sends leave events that nothing reads).
- [ ] **NEW** The e2e leave test left Amina with approved/rejected/cancelled/changes-requested requests and a balance adjustment (+2); re-seed before the real-phone test.

### Schedules findings
- [x] **Backend (new):** draft schedules now generate `draft` shifts that only the planner sees (employees, the live board, the manager screens, leave logic and check-in ignore them via `LIVE_SHIFT`); publishing flips them live; `PATCH /shifts/{id}` can reassign employee/site (refused once the shift has a check-in); `DELETE /shifts/{id}` cancels one occurrence; the planner endpoint returns titles and hides cancelled shifts; copy-week keeps drafts as drafts. 3 new tests; French catalogue updated.
- [x] Admin planner on the API (`services/schedule.ts`): week/day/month grids read the real shifts (two weeks back to five ahead of the current week), create schedule (recurring, rotation, intervention) in one call, drag/resize/reassign/delete a shift, publish, copy previous week, assign an open intervention. Verified with curl.
- [x] (resolved on `feat/publish-gate-and-site-managers`: 8f87188, every publish goes through the conflicts gate (browser check pending)) **NEW** Publishing always sends `confirm_conflicts: true`, so leave/holiday/overlap conflicts the server detects are published silently; the publish dialog should call `/schedules/validate` and show them first.
- [x] The "New schedule" form's conflict preview and the planner now use approved leave and holidays from the leave module (still not the server's `validate` result).
- [ ] **NEW** Overnight shifts show cut at midnight; moving keeps their length, resizing them is ignored.
- [ ] **NEW** A shift cannot be unassigned (the server needs an employee); the planner shows an error and rolls back. Employee groups do not exist on the server, so "group" mode is empty.
- [x] (resolved: publish applied it since Session 2026-10-28; shifts created or reactivated after publish now start on leave too, on `feat/publish-gate-and-site-managers`: d07b262, f01428e) **NEW** Approved leave that overlaps a draft shift is not applied when the schedule is published (the shift stays "scheduled" instead of "on leave").
- [ ] **NEW** The planner loads one fixed window when you sign in; navigating beyond it, or other admins' changes, do not appear until reload. No live updates for schedules yet.
- [ ] **NEW** The planner identifies people by name, so two employees with the same name would be confused.
- [x] `messages.mo` is committed and `ruff check src tests` is clean (checked 2026-12-10).

### Dashboard findings
- [x] Dashboard on real data: KPIs, map, punctuality, methods and the activity list are counted from the day's records (today = live board, other days of the month = loaded history); trend and the "vs yesterday" change come from `GET /dashboard/overview`; the "updated N s ago" indicator and pause use the real feed; the simulated event stream (`use-live-feed.ts`) is gone.
- [x] Attention panel: dismiss flag → alert approve; set check-out → record edit to the scheduled end; unscheduled check-ins and uncovered interventions come from alerts (approve/reject on the server).
- [x] Pending-leave KPI and the leave items in the attention panel now read the real leave requests.
- [x] (resolved on `feat/legal-status-and-1b`: bb26aee, buttons gated by the server's permissions, honest toasts (browser check pending)) **NEW** "Remind" (missing check-out) and "notify" (uncovered) in the attention panel only hide the item locally; no backend call exists for them.
- [ ] **NEW** Trend shows only days that have data; on a fresh DB that is just today, so the chart and its change are nearly empty until history builds up. Other KPI "vs yesterday" changes are flat (only expected/present come from the API).
- [ ] **NEW** Past days only cover a rolling 31 days (today and the 30 before) and only rows that exist as records; a day whose absences were never recorded shows too few "expected".
- [ ] **NEW** The Sites page headcounts (expected/present/late...) are filled once at sign-in and go stale; they are not refreshed by the live feed.
- [x] (removed in c560510) `data/live.ts` held unused demo exports (`UNSCHEDULED`, `UNCOVERED`, `STREAM_POOL`, `BOARD_EVENTS`, `METHOD_SPLIT`, `QR_RECORD_IDS`) (no code reads them any more except their own definitions); remove in the cleanup phase. Fixed: attendance and live board no longer label records 5 and 11 as QR check-ins (a demo rule).

### Alerts findings
- [x] Alerts page on the API (`services/alerts.ts`): list, lazy detail (evidence, device, notes), approve/reject, bulk resolve, notes, escalate. Verified with curl: a mock-location, out-of-fence check-in raised a high alert; list, detail, note, escalate and approve all worked.
- [ ] **NEW** Escalation targets come from `GET /users` (needs the users permission); without it the Escalate button is hidden.
- [ ] **NEW** Alert reject has one outcome on the server ("absent" vs "invalid" in the UI is kept locally only); "resolved by" is not returned by the API, so the resolved banner has no name after a reload.
- [ ] **NEW** Alert list shows distance-based wording only after the detail is opened (the list endpoint has no distance); previous-check-ins history is empty (API gives only a count of past flags); selfie images are not displayed (URLs not used yet); the map pin is placed from distance with a made-up bearing, not the real check-in point.
- [ ] **NEW** Uncovered-intervention alerts have no title/slot text from the API, only the reasons.
- [x] (removed on `feat/admin-no-demo-data`: daa68d1 (browser check pending)) Call/message buttons on an alert are still toasts.
- [ ] **NEW** The e2e alert test deleted and re-created Amina's check-in today (flagged, then approved); Amina is bound to device `e2e-device-0001`.

### Step 3b findings
- [ ] **NEW** The e2e check just run left test data again: Amina is bound to device `e2e-device-0001` and has a check-in today; Joseph has a proxy check-in. Re-seed (`make reset && make seed`) before testing on a real phone.
- [x] Live board now updates by WebSocket (`services/realtime.ts`, `features/auth/live-feed.tsx`): a push triggers a debounced reload; reconnects with a fresh ticket and backoff; falls back to 10 s polling while disconnected. Pausing the board stops reloads. (User note in `OTADD.md`: live services should use WebSocket.)
- [x] Flag toast restored: `loadToday` reports rows that became flagged between reads.
- [ ] **NEW** Live board clock uses the first site's time zone for every site.
- [x] (resolved on `feat/admin-no-demo-data`: daa68d1 (browser check pending)) Live board "remind" bulk action is still a toast only; row "call" shows a made-up number (`phone + 10 + id`). Remind calls `POST /attendance/remind`; call removed.
- [x] (resolved on `feat/close-1c-1d`: b8d522c, 48c271c, a291f68, d78e352; attendance, dashboard, alerts, employee profile, site detail, users, top bar, planner and leave read today in the site's or company's zone, and `DEMO_*` is deleted (browser check pending)) **NEW** `DEMO_TODAY/MONTH/YEAR` now follow the real date, but the screens still work on a day-of-month number inside the current month (breaks across month ends) and the dashboard's other-day figures are still fabricated (`dayFactor`). (`dayFactor` is gone: 27f438a. The attendance filters, add-record dialog and custom-range labels that used `DEMO_TODAY` / fixed October 2026 dates now use real site-local dates: b8d522c, a291f68.)
- [ ] **NEW** Proxy check-ins made from the dashboard are stored with method `admin`, so they show as "admin", not "proxy".
- [ ] **NEW** Job titles are mapped from the employee's title to the board's job list best-effort (default "site technician").
- [x] Attendance page on the API (`services/attendance.ts`): past days over a rolling 31-day window (`loadHistory`), edit times/status (PATCH, or a manual record when the row has none yet), delete, notes, manual record, flag approve/reject (via the record's alert), bulk absent. Verified with curl: edit, note, manual create, list, delete.
- [x] (resolved: server-side approve of non-flagged records since 27f438a; toasts use the processed count, 6774a6c (browser check pending)) **NEW** Approving a non-flagged record does nothing on the server: `POST /attendance/bulk {action: approve}` returned `processed: 0`. The "approved by" state exists only in the UI; the success toast still shows.
- [ ] **NEW** Flag review (`reviewFlag`) was not exercised: no flagged record existed to test with.
- [x] (resolved on `feat/admin-no-demo-data`: ac4a477, 6b0cc93 (browser check pending)) Record drawer notes and edit history only show for the current session; they are not read back from the server.
- [ ] **NEW** The attendance page only covers a rolling 31 days (today and the 30 before); earlier days are not reachable. Export still uses the loaded rows only.
- [ ] **NEW** "Add record" can only pick employees who have a shift today (it lists today's board rows); the evidence upload, which never reached the server, was removed (daa68d1).
- [x] (resolved on `feat/admin-no-demo-data`: saved views removed, daa68d1 (browser check pending)) Saved views and the "Paris late" default view are demo data; the filters still offer demo branch codes.
- [x] (resolved on `feat/legal-status-and-1b`: bb26aee (browser check pending)) **NEW** Dashboard "attention panel" actions (clear flag, close missing check-out, remind, unscheduled, uncovered) still change local state only.

### Design findings (step 3b)
- [ ] (dates resolved on `feat/close-1c-1d`: b8d522c, 48c271c, a291f68; the numeric record ids remain) **NEW** Attendance, live board, alerts and dashboard screens are built on a fixed demo date (`DEMO_TODAY = 15 Oct 2026` in `data/live.ts`), a simulated clock starting at 10:42, numeric record/employee ids and a "day of October" `date` field. They can't just be fed API data; each needs its data layer reworked (real dates, string ids). Approach: start with the live board (rows match `/attendance/live`), then dashboard, then attendance table/drawer, then alerts.

### Housekeeping
- [x] `.vscode/settings.json` no longer modified (tree clean, 2026-12-10).
- [x] (stale) Background API and containers note from an earlier session.
- [x] Work is committed on `integration/all-branches`.

## 3. Next steps, in order
1. **Unblock device testing:** reset the two fake device bindings, re-run the seed from scratch, confirm it end to end.
2. ~~Admin 3b~~ done in code: live board, attendance page, alerts, dashboard.
3. ~~Realtime (4)~~ done for the admin live board and the mobile manager roster.
4. **Run it for real:** open the admin in a browser and the mobile app on a simulator; walk the check-in → admin-sees-it flow; fix what breaks.
5. ~~Schedules and leave (3c)~~ done in code; next **settings, users/roles, reports, audit, billing, employee profile (3d)**.
6. **Close mobile gaps:** attachment uploads, push token, 426 handling, idempotent proxy replay.
7. **Admin gaps:** MFA step, onboarding/sign-up, invite, profile, ETag handling, pagination.
8. **Backend tests** for the new role logic; compare the two spec docs with the code.
9. **Cleanup (5):** remove mocks, update docs/READMEs, add a one-command dev script, review `.gitignore`.

## 4. Change log
- Phase 0: seed script, `make seed`, env files.
- Phase 1: mobile HTTP client + all repositories; `siteId` on proxy flow; mapper tests.
- Backend: site-manager role grant; branch un-archive.
- Phase 2: admin sign-in, `/me`, session gate, workspace picker, sign-out.
- Phase 3a: admin branches/sites/employees read and write through the API; demo stores cleared on sign-in.
- Step 1: DB wiped and re-seeded; manager role verified. Site headcounts from `/attendance/live`.
- Phase 4: WebSocket live feed in the admin; fixed the worker job-name bug (outbox relay was not running); `make worker`.
- Mobile manager screens use the shared WebSocket (one socket for all manager screens).
- Reports, audit log, billing/plans and my-profile on the API.
- Users & roles on the API (roles, users, invite, assign, revoke); permission catalogue aligned with the server; UI gating from `/me` permissions.
- Settings on the API (company, attendance rules, approval levels, notifications, leave types, API keys, webhooks); verified with curl.
- Leave on the API (inbox, decisions, balances, types, holidays, coverage); planner conflicts use real leave.
- Schedules: backend draft shifts, reassign and cancel; admin planner on the API.
- Dashboard on real data (records, overview endpoint, attention panel via alerts); simulated live stream removed.
- Alerts page on the API (list, detail, resolve, bulk, notes, escalate).
- Attendance page on the API: history, edit, delete, notes, manual record, flag review, bulk actions.
- Step 3b (part): `services/attendance.ts` loads today's board, proxy check-in and mark-absent via the API; 10 s poller; live board clock is real; verified with an employee check-in + proxy check-in against the live API.
- Employees CSV import creates employees one row at a time through `upsert` (phones need a country code, e.g. +237…); failed rows are reported, others still import.
- Plain-record approval: backend appends an `approval` entry to `edit_history` on bulk approve and exposes `approved_by/approved_at` on live rows; admin shows it in the record drawer.
- Revoked dashboard users stay listed with status "revoked" (`GET /users`) and can be restored with `POST /users/{id}/restore` (needs a role and scope). Admin restores them read-only (viewer, company scope); change the role afterwards. Test: `test_a_revoked_dashboard_user_stays_listed_and_can_be_restored`.
- Still open: "Resend invitation" for dashboard users, employees pagination above 200, leave attachment viewer, mobile attachment upload and push token registration, SSO stub.
- Resend invitation for dashboard users: `POST /users/{id}/resend-invite` expires earlier links and emails a fresh 7-day one with the same role; admin "Resend invitation" calls it and toasts on success or failure. Test: `test_resending_an_invitation_replaces_the_old_link`.
- Mobile attachments: leave requests and corrections now upload the picked file (`leave-attachment` / `correction-attachment`) and send the key; push token is registered with `PUT /devices/me/push-token` when notifications are allowed in setup. Typecheck and 68 jest tests pass. Untested on a device; dev backend hands out placeholder upload URLs, which are skipped.
- Gap: editing a pending leave request without picking a new file sends no `attachment_keys`, and the API defaults that to an empty list, so the old attachment may be dropped. Needs a decision: keep existing keys on the server when the field is omitted.

- Leave edit: `PATCH /me/leave/requests/{id}` keeps existing `attachment_keys` when the field is omitted (test added). Test helper `Employee.patch` added.
- Admin employees: `loadOrg` pages through `/employees` (200 per page) until a short page, so no cap.
- Leave attachment viewer: `GET /leave/requests/{id}` now returns `attachments: [{key,url}]` (presigned, 5 min); the drawer shows download links instead of the fake preview (dev storage URLs are placeholders). Removed unused preview strings.
- Cleanup: removed unused demo exports (STREAM_POOL, BOARD_EVENTS, METHOD_SPLIT, QR_RECORD_IDS), the demo `/invite` page, scratch API/worker and the `staffsync_scratch` database. Backend suite, ruff, admin typecheck/i18n/keys pass.
- API sequential test (fresh scratch DB + seed, scratch API on :8001, torn down after): owner login; 35-endpoint read sweep clean (400s only for missing required params; billing invoices 503 without Stripe keys); mobile OTP login, device register, push token, scheduled check-in (late, shift linked), live counters, unscheduled check-in needs `accept_unscheduled` (flagged, not on the live board by design), check-out, record edit + note, alerts list/detail, leave preview/create/edit/approve with mobile reading it back, role create/delete, audit, dashboard, billing plans. No backend bugs found. Seed shifts are 08:00-17:00 Douala, so outside those hours check-ins are unscheduled.
- **Not covered by this test** (needs a browser/phone): all admin screens, mobile UI, offline queue replay, WebSocket in the browser, proxy check-in with PIN, MFA, sign-up wizard, invite/reset flows in the UI.
- Mobile: 426 update screen, proxy idempotency key, `UNSCHEDULED` now mapped for proxy checks (was falling to a generic error), manager add-note mapping verified against the API (body field, `employees.view` held by site managers). tsc clean, 70 jest tests pass. ESLint config fails to load in this environment (pre-existing), not run.
- Admin: employee list Resend invitation and Reset device now call the API (were toasts only). Form no longer invents a badge PIN client-side (it was never sent); the badge/PIN is issued from the profile and shown once, with a hint in the drawer. Typecheck, i18n and keys checks pass.
- Backend: tests for site-manager role sync and branch restore; fixed the `test_security_matrix.py` import order. Suite green, ruff clean.
- Still open: SSO, sites headcount refresh, site managers/employee assignment from the site form, `_sync_manager_role` skipping users with another role (by design), Backend API.md / Mobile App.md comparison, French check of restore/resend text, CORS/cookie for production, README/docs and a root dev script, `hasSmartphone` hardcode and web-only admin role label on mobile.
- Mobile iOS crash on launch (EXC_BAD_ACCESS in RCTThirdPartyComponentsProvider): the installed build was missing the RNDateTimePicker pod (package present, pod never installed), so NSClassFromString returned nil inside an NSDictionary literal. Fix: regenerate native project and rebuild (`npx expo prebuild --platform ios` was run; user must run `npx expo run:ios`). The ios/ folder is gitignored; Pods and build output were regenerated.
- Session 2026-10-24: scratch-stack API test of WebSocket push, proxy with PIN (incl. replay), schedules, corrections, invite/accept/reset, MFA, sign-up, import, reports, settings: all pass. Admin production build compiles.
- Admin: site editor now saves managers and employees; headcounts refresh on open and every minute; SSO buttons call the API and say it is not configured (no fake redirect). Mobile: unscheduled badge text. Backend: roster note fallback + test. Root `scripts/dev.sh` (`--seed`, `--lan`), root and package READMEs rewritten, `UI-TEST-GUIDE.md` written.
- Still open: SSO (needs provider credentials), company data export, report PDFs/scheduled emails, real object storage, email/SMS/push providers, attestation, permanent erasure endpoint, mobile ESLint config does not load, and the whole UI walkthrough in `UI-TEST-GUIDE.md`.

## Session 2026-10-25
- Admin refresh logged people out: refresh-token reuse detection treated a refresh whose response the browser dropped (reload, hot reload) as theft. A token rotated in the last 30 s is now accepted once more; later replays still revoke the session. Test updated.
- Site managers could not act on leave under one-level approval (the default): `recommend` is now allowed as advice (request stays pending, approver sees it), and the admin leave drawer has Recommend / Advise against for users who can recommend but not approve.
- Mobile sign-in is now identifier (e-mail or phone) + password, then a one-time code sent to the account's e-mail (SMS if none). Accounts without a password sign in with the code once and create one (`POST /me/password/initial`). Mobile: password field, create-password screen.
- In-app chat: direct conversations between company members and one group per site (attached members, plus anyone with the new `chat.sites` permission, which the Super admin and Branch admin roles have). Live over the WebSocket, push notifications, photos/videos/PDFs. Backend (`modules/chat`, migration 0003), admin page + sidebar badge + role-editor row, mobile Messages tab / thread / new-chat screens. Tests: `tests/test_chat.py`.
- Real file storage, profile photos (`/uploads/avatar`, `PATCH /me`), providers, SSO, PDFs and scheduled reports, company export, erasure, Play Integrity: see `Backend API.md` section 18. Credentials all live in `backend/.env.example`.
- Test fixes: helper no longer schedules a shift on yesterday just after midnight; absence test uses an explicit clock.
- Still open: iOS App Attest verification and the app sending attestation tokens; voice-note recording in chat; message edit/delete; an admin button for erasing a person; admin and mobile screens for chat were type-checked and built but **not run in a browser or on a device**; real provider accounts untested.

## Cleanup 2026-10-25
- Removed (nothing referenced them): admin `module-page`, `ui/card`, `ui/field`, `data/workspaces`, demo constants (`ALERTS` and its helper, `SEED_BRANCHES`, `COMPANY_EMPLOYEES`, `INVOICES`), 14 unused admin functions/types, 4 unused mobile functions, the Expo template `reset-project` script (it would have wiped `src/` if run), 11 unused backend enums, 8 unused backend helpers, and 5 unused Python packages (`authlib`, `firebase-admin`, `pillow`, `python-magic`, `prometheus-fastapi-instrumentator`). `google-auth` and `requests` are now declared explicitly because Play Integrity uses them.
- Found two finished features that were never connected, and connected them: the forced-update check (`APP_VERSION_MIN` now really answers 426 to old mobile builds) and the billing grace job (past-due companies become read-only after `BILLING_GRACE_DAYS`, daily at 04:00). Tests added for both.
- Rewrote `admin/docs/KNOWN-LIMITATIONS.md`, which still described the mock-data era.
- Left alone on purpose: `OTADD.md` (your own notes), `greenlet` and `python-multipart` (needed at runtime although never imported by name).
- Mobile keyboard handling: `Screen` and `BottomSheet` now lift their content (footer buttons included) above the keyboard, dismiss it on tap-outside and on drag, and scroll a focused field into view; the correction sheet, chat thread and country list got the same. Type check and jest pass; **not tried on a device** (see UI-TEST-GUIDE B0).

## Credentials 2026-10-26
- New employees and invited dashboard users get a random **temporary password** by e-mail (SMS for employees without an e-mail) and must choose their own at first sign-in (mobile create-password screen, dashboard "Choose your password" step). Existing accounts keep their password. Employee lookup is e-mail first. Migration `0004` adds `users.must_change_password`. Dashboard-user temporary passwords expire with the 7-day invitation. Tests: `backend/tests/test_credentials.py`.
- Seed: owner `admin@admin.com` / `admin12345`; every seeded employee (including `+237695681690`) has the same fixed password, set through the real endpoints; the seed also clears the "wait a minute" code timer it triggers.
- Employee form: one "Send sign-in details" switch; e-mail or phone is enough.
- Dashboard phone input: new reusable `PhoneField` (`admin/src/components/ui/phone-field.tsx`) with a searchable country selector (flag + calling code, name search in EN/FR, `+code` search, paste an international number to switch country), backed by `libphonenumber-js` (`admin/src/lib/countries.ts`). The employee form now sends the number in international form and validates it for the chosen country. The sign-up wizard's phone field is unchanged.
- Dashboard feedback: toasts are now alert-style messages in the top-right corner (icon, colour by type, close button, pause on hover; `components/ui/toast.tsx`). Every save/delete/send through the API client shows a full-screen waiting overlay with a centred spinner after 300 ms (`store/busy.ts`, `components/ui/busy-overlay.tsx`; `withBusy()` for other slow work). Reads, chat, previews and sign-in forms are exempt (`QUIET` list in `lib/api-client.ts`).

## E-mail design 2026-10-26
- All e-mails use one branded layout (`backend/src/staffsync/core/mailing.py`): logo embedded in the message, dashboard theme colours as inline styles (e-mail programs ignore Tailwind classes and style sheets), a large box for codes and temporary passwords, a button with the address repeated underneath, EN/FR, plus a plain-text version. Messages with no designed content (billing notices) get the same frame.
- Sending now uses `aiosmtplib` directly (replaces `fastapi-mail`); `email-validator` and `aiosmtplib` are declared dependencies. Real e-mails that carry designed content: sign-up code, sign-in code, password reset, dashboard invitation, employee sign-in details, company export, scheduled report.
- `backend/scripts/preview_emails.py` writes every design to `backend/.email-preview/` for a browser. Tests: `backend/tests/test_mailing.py`.
- Settings are read once at start: restart the API after editing `.env` (the start-up log now says what is active).

## Session 2026-10-28 (code-only gaps)
Done and verified without a browser or phone (backend suite + ruff, admin typecheck/i18n/keys/`next build`, mobile tsc/jest/eslint):
- **Reminders** (backend `POST /attendance/remind`, `POST /alerts/{id}/notify`; tests in `tests/test_reminders.py`). Admin: dashboard "Remind"/"Notify team" and the live board bulk "Remind" now push to phones; the live-board "Call" shows the employee's real number (or says there is none). Reminders are in-app notifications; the worker turns them into pushes, so `make worker` must run.
- **Publish with approved leave**: shifts that fall inside leave approved before publishing start as "on leave" (test in `test_business_flows.py`).
- **Selfie retention** now deletes the stored files before dropping the references (`purge_selfies`, test in `test_providers.py`).
- **Chat edit/delete** (migration `0005`, `PATCH/DELETE /chat/messages/{id}`, live events `chat.message_updated` / `chat.message_deleted`); admin hover buttons and mobile long-press; "edited" marker. Tests in `test_chat.py`.
- **Production cookies**: `COOKIE_SAMESITE` (strict/lax/none) and `COOKIE_DOMAIN`, documented in `.env.example`; CORS was already env-driven (`CORS_ORIGINS`). Test added.
- **Publish conflicts**: the planner's publish now asks the server first; if it finds overlap/leave/holiday/not-at-site conflicts a dialog lists them and the person can "Publish anyway". The "New schedule" form still publishes with its own local warning.
- **Leave pushes** reload the leave inbox in the admin (only for people whose scope is the whole company: the server sends leave events on the company-wide channel only).
- **Planner**: opens on today (was a leftover "day 14"), loads a wider window and fetches new weeks when you browse beyond it; reloads when the tab becomes visible again.
- **Alerts**: the selfie is shown when the server has one.
- **Erase employee** button on the profile menu (needs the roles-manage permission; asks for the admin's password).
- **Demo leftovers removed**: the import wizard's "use sample data" (it would import fake people), the "Paris Nord · late" saved view, hard-coded `Europe/Paris` labels.
- **Mobile lint** works: `eslint` and `eslint-config-expo` were never installed (ESLint 9 pinned, 10 breaks the React plugin). The two React-Compiler rules (`set-state-in-effect`, `purity`) are warnings; 9 such warnings remain and were not rewritten because they can't be tested without a device.
- French catalogue: 17 untranslated messages filled in, `.mo` recompiled.

Still open after this session (needs a person, an account or a device):
- Everything in `UI-TEST-GUIDE.md` (browser walkthrough; phone: offline queue, selfie camera, keyboard, push receipt, badge scan).
- Real provider accounts: SMTP, SMS, Expo push, Stripe, SSO, Play Integrity, S3. iOS App Attest (needs Apple setup and an app change).
- Voice-note recording in chat.
- Not done on purpose: `_sync_manager_role` (by design), ETag/`If-Match` on the admin, planner "unassign a shift", employee groups, overnight shift display, per-site audit data, company address/date format/overtime settings (no server field).
- Re-seed (`make reset && make seed`) before real-phone testing.
- Storage is now Cloudflare R2 (`R2Storage` in `backend/src/staffsync/core/adapters.py`; settings `R2_BUCKET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, optional `R2_JURISDICTION` / `R2_ENDPOINT_URL`). Uploads are presigned PUTs (R2 has no presigned POST); checksum headers are switched off because R2 rejects them. Presigning is tested offline; **not tried against a real bucket**. The bucket needs a CORS rule allowing PUT with the Content-Type header from the dashboard origin. R2 cannot enforce an upload size limit on a presigned PUT, so the size limit is only checked when the upload address is requested.

## Idempotency keys 2026-10-28
- **Backend** (`core/idempotency.py`, ASGI middleware, Redis, 24 h): `Idempotency-Key` on any POST/PATCH with a valid access token. Same key + body → the first answer is replayed (`Idempotent-Replayed: true`); same key + other body → 422 `IDEMPOTENCY_KEY_REUSED`; still running → 409 `IDEMPOTENCY_IN_PROGRESS` (`Retry-After: 1`); bad key → 400. Only 2xx answers are kept, so a failed attempt can be corrected and resent. Skipped: `/auth/*`, `/ws/ticket`, `/chat/ticket`, `/uploads/*`, multipart, bodies over 1 MB. Endpoints that return a one-time secret (employee create/badge, user invite, API keys, webhook create, MFA, QR rotate) are protected without storing the secret: the repeat gets 409 `ALREADY_PROCESSED`. Redis down → the request runs unprotected (logged). Attendance keeps its own `client_event_id` dedupe. Tests: `tests/test_idempotency.py`; FR strings added.
- **Admin** (`lib/api-client.ts`): every POST/PATCH gets a key; keyed requests are now safe to retry automatically; identical in-flight saves are merged (double click); a save whose outcome is unknown (timeout/5xx) keeps its key for 10 min so the user's next identical submit cannot duplicate it. Opt out or reuse a key with `idempotencyKey`.
- **Mobile** (`data/http/client.ts`): same rules; tests in `data/http/__tests__/idempotency.test.ts`.
- Not covered: PUT/DELETE (already idempotent), a crash between the database commit and the Redis write (the retry would run again).
- Not tried: a browser or phone session; verified with pytest (real ASGI stack + Redis) and a scripted client check.
- Prod readiness P0 #3: staging/prod refuse to boot on dev secrets, missing JWT key / field-encryption key, localhost CORS or non-https public URL (backend/src/staffsync/core/config.py, tests/test_config_guard.py; run with `pytest --noconftest` since the default conftest needs Postgres). Note: deployments must now set JWT_PRIVATE_KEY_PEM and FIELD_ENCRYPTION_KEY.
- Prod readiness P0 #2: GitHub Actions CI (.github/workflows/ci.yml): backend (ruff, single alembic head, pytest on compose Postgres/Redis), admin (typecheck, lint, i18n, build), mobile (tsc, lint, jest), gitleaks, informational audits. Not yet run on GitHub. Admin `yarn build` currently fails locally: Next 16.4.2 has published advisories (fixed in >=16.4.5), so the build stops with SecurityFatalError. Upgrade Next first (roadmap P0 #6).
- Prod readiness P0 #6 (admin, part 1): Next + eslint-config-next 16.4.2 -> 16.4.6; build, typecheck, lint pass; admin audit 23 -> 16. Remaining high/critical: cross-spawn (eslint, dev only), follow-redirects (axios), dompurify (jspdf), xlsx (no patched npm release: use the SheetJS tarball or replace). Mobile audit (203) not yet triaged.
- Prod readiness P0 #6 (admin, part 2): yarn resolutions for cross-spawn, dompurify, follow-redirects. Admin audit now 10 findings, only xlsx 0.18.5 high (export-only use in admin/src/lib/export.ts); patched 0.20.3 is only on cdn.sheetjs.com, awaiting decision.
- Prod readiness P0 #6 (mobile): re-resolved ws, node-forge, cross-spawn in mobile/yarn.lock within their existing semver ranges. Audit 203 -> 112 (0 critical, 1 high, 111 moderate). Every finding is build/test tooling (Expo CLI, Metro, Jest, eslint), none in the app bundle. Remaining high: zod 3.x under @expo/cli (needs a major bump inside Expo's CLI; waived, dev-only). tsc, lint (0 errors) and 79 jest tests pass.
- Prod readiness P0 #7 (part 1): mobile `USE_MOCK` is now `__DEV__ && EXPO_PUBLIC_USE_MOCK==='1'` so release builds cannot use mock data. Admin: removed fixtures UNCOVERED (fake 'uncovered intervention' notifications), FENCE_HEALTH (fake geofence health badges; the live board now shows only the real fence shape) and UNSCHEDULED. Still open: stores still seeded from admin/src/data/* (sites, employees, settings, plans, records) and later replaced or cleared on sign-in (services/org.ts clearDemoData); settings, plans/billing and attendance seeds need their own API wiring before the seeds can go. DEMO_TODAY/DEMO_MONTH are just 'now' and are fine.
- Prod readiness P1 (Docker): backend/Dockerfile is now multi-stage, pinned python:3.13-slim-bookworm and uv 0.11, non-root (uid 10001), uvicorn --workers WEB_CONCURRENCY (default 4; no new dependency, gunicorn was only a comment), HEALTHCHECK on /api/v1/health/live; added backend/.dockerignore (keeps .env, .venv, tests, .storage out of the image). Built and run locally: non-root, 2 workers, healthcheck healthy, image 557MB. Not yet done: image digest pinning, worker image/compose for prod, proxy-headers config, writable volume for local storage if R2 is unset.
- Prod readiness P1 (retention): audit finding corrected: purge_selfies already deleted stored files. Fixed the real gap: anonymise_deleted_employees now deletes the employee photo and user avatar files (retry on failure) instead of only nulling the keys; test added (fails without the fix). Backend suite verified green: 150 passed, run on a temporary Postgres+Redis on spare ports because another project holds 5433/6380 locally (CI uses its own stack). INTEGRATION-STATUS.md line 36 about selfie files is stale.
- Root Makefile mirrors CI (make ci | backend | backend-test-isolated | admin | mobile | secrets | audit). backend/tests/conftest.py reads TEST_PG_PORT/TEST_REDIS_PORT (default 5433/6380). Verified locally: backend 150 passed (isolated), admin and mobile green. gitleaks: 9 reviewed false positives in .gitleaksignore; 1 real: a JWT_SECRET committed in backend/.env.example since 9784b93 (also the SERVER_PEPPER there); both replaced with placeholders, the config guard now rejects 'change-me' values. History not rewritten: treat both values as compromised and never use them outside local dev. `make secrets` stays red on that historical finding until it is rotated and acknowledged in .gitleaksignore.
- Backend pip-audit (first run): 8 advisories in brotli, dnspython, opentelemetry-api, pyasn1; patched in uv.lock only, now 0 known. Makefile/CI audit now exports the locked requirements (a bare uvx pip-audit audits its own env). Makefile isolated-test readiness check fixed (TCP check: the postgres image restarts after init). Fixed a date-dependent test (leave booked on a weekend failed on some days of the week). Backend: 151 passed.
- Prod readiness P1 (authz/IDOR): tests/test_tenant_isolation.py: company B's admin sweeps every id route with company A's real ids (70+ calls, 11 id kinds); none succeed or 5xx, A's data unchanged; an employee cannot read or comment on a colleague's record. No leak found. Not yet covered: shift, holiday, webhook, correction, report, export ids. Makefile: PYTEST_ARGS for backend-test-isolated. Backend: 153 passed.
- Prod readiness P1 (proxy/lockout): backend/Dockerfile runs uvicorn with --proxy-headers --forwarded-allow-ips $FORWARDED_ALLOW_IPS (default 127.0.0.1). Deploy must set it to the load balancer's address/CIDR, otherwise all users share the proxy IP for rate limits, sessions and the audit log. Verified in the built image: via a trusted proxy the real client IP is logged; a spoofed X-Forwarded-For from an untrusted address is ignored. Audit finding corrected: a server-side account lockout already existed and is tested.
- Prod readiness P1 (IDOR, complete): the tenant sweep now seeds every id kind (23) and calls all 99 id routes as another company's admin; no leak. It fails if a route gets a new unseeded id kind. Verified it bites: a planted missing ownership check on webhook deliveries is reported; a planted missing company filter on leave balances is still blocked by RLS. Backend: 153 passed.
- Prod readiness P1 (mobile offline queue): queue now encrypted at rest (AES-256-GCM, key in Keychain/Keystore), owned by one user (another user's queue is wiped at sign-in instead of being replayed under the wrong account), wiped with photos and key on sign-out, selfie/proxy photo files deleted after the server answers. Tests: 88 passed (9 new). Needs a device check: native AES does not run under Jest.
- Prod readiness P1 (push token): registration was only on the first-run setup screen; now on every signed-in launch/reconnect and OS token rotation, never prompting. New backend DELETE /devices/me/push-token (only from the bound phone, idempotent) called on sign-out so a signed-out employee's notifications stop reaching the phone; backend test added. Mobile: 90 passed. Blocked on `eas init` for a projectId.
- Prod readiness P1 (admin If-Match + paging): admin/src/lib/versions.ts tracks the version of employees, sites and attendance records from list/edit responses and sends If-Match; on 409 VERSION_CONFLICT it reloads then shows the server's message. Fixed single-page reads: retiring a branch moved only its first 200 employees; alerts lists showed only the first 200. Backend test for the stale-edit flow. Admin typecheck/lint/i18n/build green; backend 155 passed.
- Tracking: PRODUCTION-CHECKLIST.md now mirrors every open item here (Feature gaps section); closed 4 stale items (scheduled report emails are sent hourly, messages.mo committed, demo exports removed, housekeeping).

## Admin demo data removed 2026-12-10 (branch `feat/admin-no-demo-data`, browser check pending)
- The demo company is deleted and every store starts empty; company data is cleared on company switch and sign-out; invented leave and record trails are gone and the record drawer loads real detail with loading and error states (7184f30, 3e154f7, 04fb8ed, 577c8cf, ac4a477, 6b0cc93).
- Failed loads show a lasting banner with Retry (c24019e, d897ef4, 8fc4f1e); edit forms stay locked until their data has loaded (76c68c9, fdcdc53, 55c9615); branch and site managers see only the branches and sites `/me` grants, and the demo identity is gone (e727ba6).
- Buttons that only showed a toast are removed, including the help menu, onboarding SSO and logo controls, and the setup-call link (daa68d1, 2a06af3, 888b31e).
- Settings and profile fields the server can't store are removed; the branch holiday calendar and approval levels are now saved to the server (2af2c1c, 4766090).
- Checked per task with typecheck, lint, i18n and build. The browser click-through has not run yet. Removed features to build later, the legal/status URLs, the `holiday_calendar_id` company check and the remaining fixed October 2026 dates are now in PRODUCTION-CHECKLIST.md.

## Legal pages, site guard and 1b closure 2026-12-10 (branch `feat/legal-status-and-1b`, browser check pending)
- Site staff and manager guard: `PUT /sites/{id}/employees` needs `employees.view` and `PUT /sites/{id}/managers` needs `users.manage`; branch-scoped callers keep other branches' site links; the site editor hides and never sends lists it can't load, and maps staff by employee id. Closes the custom-role site staff wipe. Tests in `backend/tests/test_site_members.py` (481643f, 479c60e, ab8def1).
- Attention panel buttons are gated by the permissions the server checks, and the toasts say what happened ("No one to remind", "No managers on this site to notify", "Accept check-in"). Leave attachments show an error when they fail and refresh their links every 4 min (bb26aee).
- Public `/terms`, `/privacy` and `/status` pages (draft text, en and fr, placeholders), linked from sign-in, invite and sign-up (13b7017).
- Mobile settings and login link to `/terms` and `/privacy` through `EXPO_PUBLIC_WEB_URL`; `scripts/dev.sh --lan` writes it (d31201e, 3213e68).
- "Resend invitation" was already real end to end (`POST /users/{id}/resend-invite`, test `test_resending_an_invitation_replaces_the_old_link`); no code change.
- Still open, now in PRODUCTION-CHECKLIST.md: lawyer review of the legal text and its placeholders, `PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL` and the dashboard origin in `CORS_ORIGINS` for prod, the store privacy-policy URL, `POST /employees/{id}/invite` re-sending to active employees, branch_admin no longer setting site managers, a silent no-op when a branch-scoped user unticks another branch's employee, mobile legal links swallowing `openURL` failures, the `Legal` messages sent to every client page, and the Missing check-out card showing no buttons without `attendance.edit`.

## 1b/1c batch 2026-12-10 (branch `feat/close-1b-1c-batch`, browser check pending)
- Sites save a default break (`default_break_min`, 0–480, migration 0006) and new schedules are pre-filled from it; the site editor input is capped at 480 (55f6128, 5ee3181).
- Attendance approve toasts use the server's processed count and say "Nothing to approve" at zero; server-side approve of non-flagged records already existed (27f438a) (6774a6c).
- Leave drawer "notify" switch removed: the server always notifies the employee in the app (in-app and push) (25e43af).
- Sign-up wizard team step: CSV mode removed, a note points to the Employees import, the invited count covers only people actually invited (bceda77).
- Employee editor: access, scope, leave policy and starting balances removed (link to Users & roles, note about Adjust balance on the profile Leave tab); the one-time kiosk PIN is shown after create, and switching someone to no smartphone issues a badge and shows the PIN (4201cdf). The plan limit was already read from the plan (7184f30).
- Custom roles: the data-scope picker is removed; scope is chosen per person on assignment (bbaea4b). Review fixes for role-editor scope text, PIN panel close and an unused key (0f97d13).
- Leave types create/edit/delete were already saved to the server (`POST`/`PATCH`/`DELETE /leave/types`); no code change.
- Still open, now in PRODUCTION-CHECKLIST.md: Employees CSV import drops the kiosk PIN, switching to no smartphone always issues a new PIN, dashboard access from the employee profile, per-employee leave policies and starting balances, leave carry-over and accrual, restoring deleted leave types, separate EN/FR leave type names, and the schedule break pre-fill computed only when the form opens.

## Publish gate and site managers 2026-12-10 (branch `feat/publish-gate-and-site-managers`, browser check pending)
- Branches: updates are audited as JSON, so setting a holiday calendar (`PATCH /branches` with `holiday_calendar_id`) no longer returns 500 (0a6baa7). The company check on `holiday_calendar_id` is still open.
- Schedules: shifts created or reactivated after publish (schedule update, restore, nightly extension) start `on_leave` when leave is approved; only current and future shifts are re-checked (d07b262, f01428e).
- Schedules (admin): every publish (planner, New schedule form, `createShifts`, employee profile) goes through the conflicts gate; one conflicts dialog is mounted in the app shell; the success toast and clearing of unsaved state come only after the server accepts; the publish dialog's notify choice is sent (8f87188).
- Sites (backend): `PUT /sites/{id}/managers` needs only `sites.manage`; any change to the list (removals too) needs the caller to hold every site-manager permission (403 `PRIVILEGE_ESCALATION`); a person being added must be a company member (400) and, if they hold no dashboard role, not deactivated (400), a person whose other role lacks the site-manager powers is refused (409 `HAS_OTHER_ROLE`), and a link may not widen someone's powers beyond the caller's when their scope doesn't already reach the site; same rules on `POST /sites` (66e62c3, b74bfd2). Only a site-scoped site_manager role is extended or shrunk by manager changes (a company- or branch-scoped one is left alone), and an unchanged save is no longer audited (c0094de).
- Sites (admin): branch admins pick managers from employees; managers are held by user id, so managers outside the picker (an Owner) are kept and any listed manager can be removed; refusal toasts name the person when the error carries a user id; a new site is created with its managers and staff in one POST; staff from other branches show ticked and locked for branch-scoped viewers (300e261, 5fdfb93). People who can load users pick from active users and employees with an account (one entry per user id), so an Owner can make a plain employee a site manager (`/users` lists only people with a dashboard role) (c0094de).
- Employees: `POST /employees/{id}/invite` answers 409 `ALREADY_ACTIVE` for active employees who set their own password and 409 `EMPLOYEE_DEACTIVATED` for deactivated ones; the admin shows Resend invite only for invited employees (5679737).
- Still open, now in PRODUCTION-CHECKLIST.md: changing a site manager's role in Users & roles deletes their site_manager role while their site links stay; "Site updated" shows before the server accepts an existing site's change; intervention shifts that start on leave through a schedule update raise no uncovered alert; "Publish anyway" from an employee profile doesn't refresh its schedule list and the toast is generic; an active employee still on a temporary password can only be re-invited through the API; the admin's site-manager permission list is a hand copy of the backend's; the sites list manager filter matches by name; a 403 manager refusal can't name the person. Final review follow-ups: the employee profile lists a draft (unpublished) schedule like a live one, and editing it says 'saved' although nobody gets shifts; site managers linked before 2026-12-11 for people whose other role lacked the powers still have no powers (check before production or re-seed); security pass: a branch-scoped user with sites.manage can add/remove any company member as a site manager to confirm membership and read their name/phone (audited); creating a schedule with publish: a non-conflict publish failure after create leaves the modal open, and retrying creates a duplicate; a deactivated user who still holds dashboard roles is not caught by the site-manager deactivated check; after creating a site, a failed org reload still reports 'created'; the employees list shows Resend invite for invited employees with no smartphone (the server answers NO_SMARTPHONE), the profile hides it.

## 1c/1d closed 2026-12-11 (branch `feat/close-1c-1d`, browser check pending)
- Users (backend): revoked employee-users stay listed and can be restored (`dashboard_revoked_at`, migration 0007); changing or revoking the role of someone who manages sites is refused with 409 `MANAGES_SITES` unless the new role covers the site-manager powers or is site_manager (then scoped to their sites); restore is refused over a live role; `make report-site-manager-gaps` lists managers whose roles lack the powers (read-only) (1434818, d2b2b6d).
- Admin stores roll back only the failed write (`store/optimistic.ts`) instead of reloading everything; planner writes reload only when no write is in flight, and a reload overtaken by a new write is discarded (9b12899, 942a192).
- Reloads after a successful write go through `track()` (site members, saved reports, leave, attendance proxy, sessions) and the planner's through `plannerWrite` (copy week and "Publish anyway" included), so a failed reload never fails the save; the site editor waits for the server; creating a schedule or saving a profile schedule never throws after the create ("saved as a draft; publishing failed"); profile drafts carry a badge and are published on save; Plans is read-only without `billing.manage`; `loadBalances`, `loadLeaveDetail` and `loadConversations` drop answers from a previous company (40bc7c4).
- Mobile legal links report failures with a toast; the root layout no longer sends `Legal.terms`/`Legal.privacy` to the client; the Missing check-out card has a "View" link for viewers; the CSV import shows the one-time PINs; the i18n check rejects mojibake (0d428dc, f7b4b98).
- Dates: attendance uses site-local ISO dates over a rolling 31-day window (`lib/dates.ts`), correct before the org loads, rolling over at midnight, overlap checked per employee across sites, company zone as fallback (b8d522c, 6a116f3, ee62e6d); the dashboard picker spans months, cards are keyed by ISO date and alert labels come from `created_at` in the site's zone (48c271c); the employee profile month, site history, users' last active, top bar date, onboarding time zone offsets and leave submission times use the real date too, and `DEMO_TODAY/YEAR/MONTH` (`data/live.ts`) are deleted (a291f68); the planner, the New schedule form, the site schedule tab and the leave inbox, calendar and balances read today (and the year) in the company's or the site's zone at use time, so they follow the zone once settings load and roll over at midnight; the planner's day index keeps a fixed Monday as its origin (d78e352). The attendance page now opens on "Today" (it opened on the last 7 days).
- Final review fixes: attendance writes (edit, create, approve, mark absent, flag review, delete) resolve once the server accepts, and a failed reload after them goes to the load-error banner instead of failing the write; revoke and restore in Users & roles toast success only after the server accepts and show the server's refusal otherwise, and a `MANAGES_SITES` refusal (revoke, change role) names the sites; planner reloads not tied to a write (browsing to a new window, the tab coming back) are dropped while a planner write is in flight (`plannerIdle`); `YYYY-MM-DD` dates come from one `formatToParts` helper (`isoOfInstant`) instead of relying on the `en-CA` locale format.
- Admin checked with `make admin` (typecheck, lint, i18n, date tests, build). The browser click-through has not run yet.
- Known leftovers: the alerts filter goes stale after midnight until reload; the dashboard uses the company zone's today; invite and restore can still grant a company-scoped site_manager role; `update_role` can still strand managers in cases the 409 does not cover (the gap report catches them); site managers linked before 2026-12-11 still need `make report-site-manager-gaps` run against production data; the planner's and leave calendar's first view opens on the today known at mount (UTC until settings load; the Today button follows the zone); the employee profile's upcoming card covers the current month only with a hard-coded 08:00–16:00; the audit screen, report presets and plans store still build dates in the browser's zone. All are in PRODUCTION-CHECKLIST.md.

## Local infra and e2e 2026-12-11 (branch `feat/local-infra-e2e`)
- Local Mailpit (mail), SeaweedFS S3 (uploads) and GlitchTip (`make sentry-up`, `make sentry-bootstrap`) in `make dev`; DB backup/restore scripts with `make backup-restore-test`; role-aware backend image and `deploy/compose.prod.example.yml`; `docs/deploy-runbook.md`; Sentry SDKs in admin and mobile (off without a DSN) and `mobile/eas.json`. Branch holiday calendars are now refused across companies (c986438).
- `make e2e-admin` (Playwright, own stack on API :8010, admin :3010, DB `staffsync_e2e`) and `make e2e-mobile` (Maestro on a dedicated iOS simulator). They write 60 admin and 45 mobile screenshots; `make screens` runs both tours then builds the gallery, `make gallery` rebuilds only `screenshots/index.html` (open it in a browser). The admin and mobile runs share port 8010 and the DB, so never run them at the same time.
- The runs found 7 admin, 10 mobile and 2 backend bugs, none fixed; they are listed in PRODUCTION-CHECKLIST.md under "Bugs found by the e2e runs".
- Step 0/2 items now say "code ready, needs you" (worker, `FORWARDED_ALLOW_IPS`, Sentry, `eas.json`, staging/runbook, backups). Still open and needing you: real DSNs, `eas init`, the production worker and proxy address, the staging environment, scheduled off-site backups, real devices (Android, push, selfie, offline queue).

## E2e bug fixes and launch prep 2026-12-12 (branch `fix/e2e-bugs-launch-prep`, full e2e run pending)
- Backend: `branch_admin` grants honour the permission guards (fad8b32); select-company keeps the session (a75c0d9); the invitation preview returns `role_key` (ed6481f); new companies get a 10000 seat limit (a19c14a); a check-in reuses the shift's `absent` record, keeping its comment and previous state (06fe9ae, a7e279b). Records already duplicated in an existing database are not merged.
- Admin: status page probe and password minimum (a75c0d9); Africa time zones, real employee numbers, punctuality "No data", role-aware invite perks (ed6481f); exceljs replaces `xlsx` (40d38bc, d5b86ca); billing and SSO hidden behind `NEXT_PUBLIC_BILLING_ENABLED` / `NEXT_PUBLIC_SSO_ENABLED` (50dd183); next-year leave line (9df446c).
- Mobile: sign-in keyboard layout, honest network errors, country names (95fec7f, 022d2a3); roster times, accessible names, leave screen request loop, fresh GPS fix at check-in (3bf2b50); next-year leave line (9df446c); stale sign-in error, unpaid leave, preview errors, edit balance (6e95aa6, 3080d44).
- Not proven: the Maestro suite has not run to the end with these changes, and the final Playwright and Maestro run is pending. `make screens` was not run. Nothing was checked on a real phone.
- Still open (in PRODUCTION-CHECKLIST.md): `eas init`; the duplicate-record item (waits for the Maestro history assertion); the "Save Password?" sheet; no trial enforcement; `seat_limit` is overwritten by the first Stripe subscription event once billing returns; help page and legal copy that mention billing or Stripe (owner decision).
- Found while fixing, not fixed: leave preview warnings never show against the real API; editing a `changes_requested` leave can still be blocked; the unpaid type card says "0 days left"; a failed leave submit or update shows no message on the review step.

## Analysis 2026-12-25
Open, details in `docs/ROADMAP.md` (all also in `PRODUCTION-CHECKLIST.md`):
- [x] Auto check-out fixed (`fix/auto-checkout`): the worker records the scheduled shift end, an alert asks a manager to confirm, a real check-out synced later replaces it (unless a manager edited or approved), and the setting must be `HH:MM`. Not seen in a browser or on a phone.
- [x] "Block mock location" fixed (`fix/block-mock-location`): refused on the server with `MOCK_LOCATION_BLOCKED` when on. Not tried on a phone. A refused attempt leaves only a server log line, no record or alert. The mobile app already blocks mock positions on an employee's own check-in whatever the setting says.
- [x] "Allow offline" enforced per site, and mobile offline check-in works again (`feat/roadmap-codable`). Not tried on a phone.
- [x] Notification settings decide recipients and channels (`feat/roadmap-codable`). Real e-mail and push not tried. A company that already saved the screen keeps its stored roles, without the new "owner" default.
- [x] Error and not-found pages (admin), crash screen (mobile), per-user rate limit (`feat/prelaunch-small`). Crash screen not seen on a phone.
- [x] Push titles and bodies use the recipient's language; the app saves it on the account and sends `Accept-Language`. Real push not tried.
- [x] Seed script adds today's shifts, so browser tests pass after 17:00.
- [x] Mobile cold-run test timeouts fixed: Jest `testTimeout` 30 s (first render compiles React Native components).
- [x] README links to deleted spec files removed.
- [ ] Store review needs a demo account and test site; no over-the-air updates.

Also fixed on `feat/roadmap-codable`: leave form (warnings, editing, unpaid card, submit errors), proxy location step, walk-ins missing from today's board, unscheduled flag review, live board resume, billing wording on legal pages.

Fixed after that (`fix/manual-record-employees`): "Add manual record" lists employees from the employee list, not today's board; it needs the `employees.view` permission to show names.

Next: the items that need the owner (accounts, hardware).
