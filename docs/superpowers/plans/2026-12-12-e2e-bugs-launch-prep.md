# Fix the 19 e2e bugs and launch-prep code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 19 bugs found by the Playwright and Maestro runs and finish the launch-prep code (exceljs, hidden billing, hidden SSO).

**Architecture:** Each bug gets a failing test first (turn the Playwright `test.fixme` into a real test, add pytest or jest cases, add a Maestro assertion where the bug showed on screen), then a minimal fix. Launch-prep items sit behind single default-off flags. Backend fixes come first because the admin and mobile fixes depend on them.

**Tech Stack:** FastAPI/SQLModel/pytest (backend), Next.js 16 + next-intl + zustand (admin, Playwright), Expo 58 + Expo Router + jest (mobile, Maestro).

**Spec:** `/Users/raimspires/.claude/plans/pasted-content-id-e30d-you-ar-moonlit-clarke-of-5d0556e0-3193-4363-8a1c-2055a0024162.md` (approved plan; owner decisions are in its table). Bug list: `PRODUCTION-CHECKLIST.md`, section "Bugs found by the e2e runs".

## Global Constraints

- Working branch `fix/e2e-bugs-launch-prep` off `main`. No worktrees. Never push, never force-push, never rewrite history, never delete or rename an existing branch.
- Never edit `backend/.env`, `admin/.env.local` or `mobile/.env`; only `*.example` files. Never print secrets.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Use plain, separate git commands.
- Backend error conventions: NotFound 404, Conflict 409, Forbidden 403, ValidationFailed 400, BusinessRule 422. A new user-facing message needs entries in `messages.pot` and the fr `.po`.
- Admin checks: `make admin` (typecheck, lint, i18n check including the mojibake guard, node tests, build). Mobile: `make mobile` (typecheck, lint, jest). Backend: `make backend-test-isolated PYTEST_ARGS="tests/<file>"` (paths relative to `backend/`).
- New strings in en and fr (admin next-intl files, mobile `src/core/i18n/en.ts` and `fr.ts`); French accents must be correct.
- Owner decisions binding the plan: managed mobile build; replace `xlsx` with `exceljs`; billing hidden at launch; SSO buttons hidden at launch; password minimum is the API's value (10).
- The slow e2e suites (`make e2e-admin`, `make e2e-mobile`) run only in the tasks that say so. Admin and mobile e2e share port 8010 and the `staffsync_e2e` DB, so never in parallel.
- A fix that turns out not to be a bug (leave balance, TIME_TAMPERED) is recorded in the checklist with the finding, not forced.

## Review Focus

- A user with `branch_admin` on a branch grants a role above their own: refused (Task 1 test).
- A deleted holiday still counts as a day off in leave and schedules: must not (Task 1 test).
- Select-company then a full reload keeps the session (Task 2 Playwright test).
- Password of exactly 9 and exactly 10 characters at invite and reset: 9 refused client-side, 10 accepted (Task 2 test).
- Zero check-ins today shows "No data", never `NaN%` (Task 3 test).
- An Excel export with an empty table and with non-ASCII names (accents) opens correctly (Task 4 test).
- Network failure on sign-in shows a connection message, not "invalid phone or email" (Task 5 jest test).

---

### Task 1: Backend guards and soft-deleted holidays

**Files:**
- Modify: `backend/src/staffsync/modules/branches/service.py` (the `branch_admin` grant near line 88)
- Modify: `backend/src/staffsync/modules/leave/service.py`, `schedules/mobile.py`, `schedules/service.py` (the three holiday readers)
- Test: `backend/tests/test_tenant_isolation.py` or a new `backend/tests/test_branch_admin_guards.py`

**Interfaces:**
- Consumes: `_cannot_exceed(ctx, perms)` from `staffsync/modules/users_roles/service.py:72`, already used by `sites/service.py:75` and `:111`; the HAS_OTHER_ROLE guard in the same module.
- Produces: nothing later tasks use.

- [ ] **Step 1: Write failing tests**
  - `test_branch_admin_grant_cannot_exceed_granter_permissions`: a granter without a permission cannot give `branch_admin` admins that permission; expect 403.
  - `test_branch_admin_grant_respects_has_other_role`: a user holding a conflicting role is refused as the same guard does for sites.
  - `test_soft_deleted_holiday_is_ignored_by_leave_schedules_and_mobile`: soft-delete a holiday in a calendar; the leave working-day count and both schedule readers must not treat it as a holiday.
- [ ] **Step 2:** Run each; expect FAIL.
- [ ] **Step 3:** In `branches/service.py` call `_cannot_exceed` and the HAS_OTHER_ROLE check on the `branch_admin` grant, the same way the sites service does. Add `Holiday.deleted_at.is_(None)` to the three readers (check the model for the real soft-delete column name first).
- [ ] **Step 4:** Run the new tests and `tests/test_tenant_isolation.py`; expect PASS.
- [ ] **Step 5:** Commit `fix(backend): branch_admin grants honour the permission guards; holiday readers skip deleted holidays`.

### Task 2: Admin session, status page and password length

**Files:**
- Modify: backend auth module `backend/src/staffsync/modules/auth/` (the `POST /auth/select-company` handler and service)
- Modify: `admin/src/features/legal/status-check.tsx:10,26`
- Modify: the admin invite and reset password schemas (find with `grep -rn "min(8" admin/src`)
- Test: `backend/tests/` auth test; `admin/e2e/flows/*.spec.ts` (the three `test.fixme` for these bugs)

**Interfaces:**
- Consumes: how login sets the refresh cookie (`set_cookie` in the auth router).
- Produces: nothing later tasks use.

- [ ] **Step 1: Write failing tests**
  - Backend `test_select_company_sets_refresh_cookie`: the response carries `Set-Cookie` for a new valid refresh token and the old family is revoked once.
  - Un-fixme the Playwright tests: select-company then reload stays signed in; `/status` shows "operational" against a healthy API; invite and reset reject 9 characters and accept 10.
  - Node or Vitest-style test for the schema if the admin has a pattern for it.
- [ ] **Step 2:** Run the backend test (FAIL). The Playwright ones run in Step 4.
- [ ] **Step 3:** Select-company issues a fresh refresh token in a new family and sets the cookie exactly as login does. The status probe uses the API path (`<origin>/api/v1/health/ready`, built from the same base as the other API calls); fix the comment on line 10. Set the admin password minimum to 10 and add the message to en and fr.
- [ ] **Step 4:** Run `make backend-test-isolated PYTEST_ARGS="tests/<auth test>"`, `make admin`, then `make e2e-admin`; the un-fixme'd tests must pass and nothing else regress.
- [ ] **Step 5:** Commit `fix: select-company keeps the session, status probe path, password minimum 10`.

### Task 3: Admin display bugs

**Files:**
- Modify: `admin/src/features/onboarding/constants.ts`, `admin/src/data/settings.ts` (time zones)
- Modify: `admin/src/features/attendance/model.ts` (`employeeCode`), `records-table.tsx`, `attendance-screen.tsx`
- Modify: `admin/src/features/dashboard/punctuality-card.tsx`
- Modify: the invitation screen (`grep -rn -i "perks" admin/src`)
- Test: the matching `test.fixme` cases in `admin/e2e/flows/` and node tests under `admin/scripts/*.test.mjs` where a pure helper exists

**Interfaces:**
- Consumes: the attendance API record shape (check whether it carries the employee number; add it to the API schema only if missing, with a backend test).
- Produces: nothing later tasks use.

- [ ] **Step 1: Write failing tests** (un-fixme the Playwright cases): Douala company shows an Africa zone (e.g. `Africa/Douala`); attendance rows show the real employee number; dashboard with no check-ins shows "No data", never `NaN%`; inviting a non-site-manager role shows no site-manager perks.
- [ ] **Step 2:** Run the node/unit part; expect FAIL.
- [ ] **Step 3:** Add the Africa zones (at least `Africa/Douala`, `Abidjan`, `Lagos`, `Dakar`, `Nairobi`, `Johannesburg`, `Cairo`, `Casablanca`, `Algiers`, `Accra`) to both lists and keep one source of truth if they duplicate. Replace the invented code with the employee number from the API, or hide the line when absent. Guard the punctuality division. Make the perks block depend on the invited role.
- [ ] **Step 4:** Run `make admin` and `make e2e-admin`.
- [ ] **Step 5:** Commit `fix(admin): africa time zones, real employee numbers, punctuality no-data, role-aware invite perks`.

### Task 4: Launch prep: exceljs, hidden billing, hidden SSO

**Files:**
- Modify: `admin/package.json` (remove `xlsx`, add `exceljs`), `admin/yarn.lock`, the export code (`grep -rn "xlsx" admin/src`)
- Modify: billing screens, plan limits and upgrade prompts in `admin/src` (find with `grep -rli "billing\|plan" admin/src/app admin/src/features`)
- Modify: the sign-in and invite SSO buttons
- Create: one flags module, e.g. `admin/src/lib/launch-flags.ts`, reading `NEXT_PUBLIC_BILLING_ENABLED` and `NEXT_PUBLIC_SSO_ENABLED` (default off); document them in `admin/example.env`
- Test: export tests (`admin/scripts/*.test.mjs` or the repo's pattern), Playwright check that billing and SSO are absent by default

**Interfaces:**
- Produces: `billingEnabled: boolean` and `ssoEnabled: boolean` from the flags module.

- [ ] **Step 1:** Run the `supermatt:dependency-vetting` skill on `exceljs` before installing it; record the result in the report.
- [ ] **Step 2: Write failing tests:** export of a table with accented names and an empty table produces a valid `.xlsx` that `exceljs` can read back with the same rows; with flags unset the sign-in page has no Google or Microsoft button and the sidebar and settings have no billing entries; with the flags set they appear.
- [ ] **Step 3:** Run them; expect FAIL.
- [ ] **Step 4:** Swap the library with the same output columns, hide billing and SSO behind the flags, and add `NEXT_PUBLIC_BILLING_ENABLED=` and `NEXT_PUBLIC_SSO_ENABLED=` to `admin/example.env`. Leave the backend billing code untouched.
- [ ] **Step 5:** Run `make admin` and `make e2e-admin`; then `yarn audit` (or the repo's equivalent) must not show `xlsx`.
- [ ] **Step 6:** Commit `feat(admin): exceljs replaces xlsx; billing and SSO hidden behind launch flags`.

### Task 5: Mobile auth bugs

**Files:**
- Modify: `mobile/src/features/auth/login-screen.tsx` (footer layout, line 80 error mapping, input hints), the OTP screen, the country picker and `phone.ts`
- Modify: `mobile/src/core/i18n/en.ts`, `fr.ts`
- Test: `mobile/src/features/auth/__tests__/`, `mobile/.maestro/subflows/sign-in.yaml`

**Interfaces:**
- Consumes: `AppError` and `errorKey(e)` used in `login-screen.tsx`.
- Produces: new i18n key `auth.networkError` (en and fr).

- [ ] **Step 1: Write failing tests (jest):** a network or server error from `requestOtp` shows `auth.networkError` and not `auth.identifierInvalid`; a bad phone still shows `identifierInvalid`; the country picker lists names and its search filters (`searchByName`).
- [ ] **Step 2:** Run `make mobile`; expect FAIL on the new tests.
- [ ] **Step 3:** Fix the error mapping (only a real invalid input is `identifierInvalid`). Keep the password field visible with the keyboard open (keyboard-avoiding or scrollable form). Add `textContentType`/`autoComplete` hints to the OTP input (`oneTimeCode`) and the password field. Make the picker render names and filter.
- [ ] **Step 4:** Update `sign-in.yaml` to drop the workarounds (hide keyboard before the password tap) only if the fix makes them unnecessary; keep them if they are harmless. Run `make mobile`. The mobile e2e run happens in Task 6.
- [ ] **Step 5:** Commit `fix(mobile): sign-in keyboard layout, honest network errors, OTP autofill hints, country picker names`.

### Task 6: Backend duplicate attendance, mobile screens, accessibility

**Files:**
- Modify: `backend/src/staffsync/modules/attendance/service.py` (and the job that writes `absent` records)
- Modify: `mobile/src/features/manager/roster-screen.tsx` (timestamp, "+" label at line ~205), `mobile/src/features/leave/new-leave-screen.tsx:34`, the radio-card components used by onboarding language, leave type and settings language
- Test: backend attendance test; mobile jest; `mobile/.maestro/*.yaml`

**Interfaces:**
- Consumes: Task 5's i18n files.
- Produces: nothing later tasks use.

- [ ] **Step 1: Write failing tests**
  - Backend `test_checkin_after_absent_reuses_or_supersedes_absent_record`: after an `absent` record exists for a shift, a check-in leaves exactly one effective record for that shift, and today's schedule reports it as checked in.
  - Jest: roster time is formatted (no `T…Z` in output); `useLeaveRequest` is not called with an empty id (`enabled: !!editId`); radio cards and the roster "+" button expose distinct accessible names.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Decide the duplicate-record fix in the backend (reuse or supersede the `absent` record when a valid check-in arrives for the same shift) and say which in the report. Format the roster time with the existing date helpers. Add `enabled: !!editId`. Give the radio cards their label text as accessible name and the "+" a distinct label (new key `manager.addProxyCheckIn`, en and fr).
- [ ] **Step 4: Investigate two items, record the findings in the report:** (a) the leave balance after a request ("0 pending", unpaid "0 / of 1 days left"): reproduce against the e2e stack; fix if real; (b) `TIME_TAMPERED` on a simulator check-in: find which comparison trips it; fix if it can also hit real phones, otherwise document it as simulator-only.
- [ ] **Step 5:** Run backend tests for attendance, `make mobile`, then `make e2e-mobile` once (about 16 minutes) with a Maestro assertion that Home no longer shows "Check in" after the check-in and that no duplicate appears in history.
- [ ] **Step 6:** Commit `fix: one attendance record per shift; roster time, leave screen request, accessible names`.

### Task 7: Docs, checklist, screenshots

**Files:**
- Modify: `PRODUCTION-CHECKLIST.md`, `INTEGRATION-STATUS.md`, `docs/deploy-runbook.md`, `mobile/.maestro/README.md`, `admin/e2e/README.md`

- [ ] **Step 1:** Tick each fixed bug with its commit hash; for a bug that was not a bug, tick with the finding. Mark the decided items: managed build, exceljs (replace the `xlsx` item), billing hidden, SSO hidden.
- [ ] **Step 2:** Runbook: add the VPS plus Docker plus R2 specifics (`deploy/compose.prod.example.yml`), the commands to generate `JWT_SECRET` and `SERVER_PEPPER` at deploy time (for example `openssl rand -base64 48` for the secret) with the note to put them only in the production environment, and the `eas init` steps for a managed build.
- [ ] **Step 3:** In the checklist, list the Terms and Privacy placeholders the owner must fill (`[Company legal name]`, `[Registered address]`, `[privacy contact email]`, sub-processors) next to the lawyer-review item.
- [ ] **Step 4:** Run `make screens` (admin tour, mobile tour, gallery; about 35 minutes) and confirm `screenshots/index.html` builds with no empty section.
- [ ] **Step 5:** Commit `docs: checklist, runbook and status after the bug-fix branch`.
