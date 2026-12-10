# Design: remove demo data and fake controls from the admin (checklist Step 1a + 1b)

## Context / intent
StaffSync is going to production (PRODUCTION-CHECKLIST.md, Step 1: "no fake data, no lost data"). The admin dashboard (Next.js, `admin/`) was built on a demo company and still ships it: stores are seeded with fake sites, employees, reports, users, sessions, etc. Most screens are wired to the API now, but the seed stays on screen whenever a load fails or a permission is missing, and ~20 buttons only show a toast. A customer must never see fake data or a control that pretends to work.

## Decisions (made with the user, Q1-Q10)
- Q1: demo data is **deleted entirely** (no dev demo mode, no sales demo).
- Q2: scope = demo data **and** toast-only / fake buttons.
- Q3: a failed load must be visible, never an empty screen alone (refined by Q11 below: no banner existed, so a lasting one is built).
- Q4: branch-admin picker (`ADMIN_POOL`) is **hidden**.
- Q5: all toast-only buttons hidden, including call / message / email.
- Q6: settings fields the server can't store are **hidden**.
- Q7: "Book a demo" and "Contact sales" hidden.
- Q8: logo upload and "open selfie" hidden too (wired post-launch).
- Q9: no test runner added; verify by typecheck, lint, i18n check, build, browser click-through.
- Q10: fake controls are **deleted** (code + now-unused translations), not flagged off. Git history keeps them.
- Q11 (corrects Q3: no banner existed, only a vanishing toast): build a **lasting load-failure banner with Retry**, one entry per failed loader, cleared on successful retry; the live-board 10 s poll reports once, not every tick.
- Q12: **fix branch/site-manager scoping** in this task: use all `me.scope.branch_ids` / `site_ids` from `/me` instead of the demo ids `"pn"`/`"pd"` (today real managers see wrong or empty site lists).
- Q13: **editable forms are locked until their data loaded** (settings, users & roles, other editable screens), so a save after a failed load can never write blanks over real data.

## Goals
- No module under `admin/src/data/` exports fake company data; stores start empty.
- Every screen shows real data, or an empty state, or (on failure) the lasting load-failure banner.
- No button/field that only toasts or silently doesn't persist.

## Non-goals
- Building any missing feature (logo upload, selfie viewer, contact links, branch admins, extra settings columns).
- The `DEMO_TODAY` midnight-freeze / day-of-month model (checklist 1d, separate task). The `data/live.ts` date exports stay as they are.
- Adding a test runner.

## Anti-goals (would be a failure even if it "works")
- An admin sees an empty list and thinks they have no employees when the server was actually down (hence Q3).
- Removing legitimate static catalogs (time zones, date formats, job titles, plan card copy, audit action names, notification/webhook catalogs) along with the demo data.

## What changes (from the exploration, file:line evidence)
1. **Seeds → empty initial state**
   - `store/data.ts:31-32` (RECORDS/HISTORY), `store/employees.ts:41` (EMPLOYEES), `store/leave.ts:44`, `store/sites.ts:44-45` (MANAGED_SITES/BRANCHES), `store/users.ts:45-46` (SEED_ROLES/USERS), `store/settings` (DEFAULT_SETTINGS "Batiplus Group" → neutral empty defaults; SEED_LEAVE_TYPES/KEYS/HOOKS → empty), `store/plans.ts` subscription (SEED_SUBSCRIPTION → null/loading; plan copy stays), `store/reports.ts:10` (2 sample reports), `store/schedule.ts:45` (`initialShifts()`, `INITIAL_INTERVENTIONS`), `store/profile.ts:23-28` (fake phone, 3 fake sessions).
   - Delete the demo exports from `data/records.ts`, `data/employees.ts` (keep `JOB_TITLES`; `PLAN_LIMIT` replaced by the server seat limit from billing), `data/leave.ts`, `data/sites.ts`/`data/org.ts` (keep `TIMEZONES_EU`; delete `ADMIN_POOL`, `COMPANY_NAME`, `SEED_SITES`), `data/users.ts`, `data/settings.ts` seeds (keep catalogs), `data/plans.ts` seed subscription, `data/alerts.ts` `FENCE_RADIUS`/`ESCALATION_ADMINS` (dead).
   - `clearDemoData()` (`services/org.ts:328`) becomes unnecessary: delete it and its call in `loadMe()` (`services/auth.ts`).
2. **Demo identity leftovers and real scoping (Q12)**: delete `IDENTITY` ("Claire Vasseur"…) and `ROLE_BRANCH/ROLE_SITE` ("pn"/"pd") from `lib/permissions.ts:15-30` incl. the `DEFAULT_SCOPE` ids. `accessFromMe` (`services/auth.ts:52-56`) keeps **all** `me.scope.branch_ids` / `site_ids` (stored in the access/session store) instead of only the first; `roleSiteIds` (`lib/scope.ts:7-11`) uses them: branch role → sites whose `branchId` is in the user's branch ids; site role → the user's site ids. Default scope = the user's first branch / site from `/me`. Identity fallbacks (`store/use-access.ts:29`) use the real `/me` name/email, or empty. Sign-in footer hint "Prototype: password 'staffsync'…" (`sign-in-form.tsx:354`, `messages/*.json`) removed.
3. **Load failures visible (Q11)**: new store `store/load-errors.ts` (map loaderKey → {message, retry()}) and a `LoadErrorBanner` rendered in the admin layout (persistent, translated en+fr, "Couldn't load {what}. Retry"). In `loadMe()` (`services/auth.ts:59-83`) and `live-feed.tsx:28-31`, replace `.catch(() => undefined)` with `track(key, loader)` (see plan Task 1); a successful load (first or retry) clears its key; repeated failures of the same key (the 10 s live poll) update one entry instead of stacking. Loaders skipped for lack of permission are not errors. The existing `SyncErrorToaster` stays for failed *saves*.
3b. **Save guard (Q13)**: each editable store gets a `loaded` flag set by its loader on success. Settings, users & roles, leave types/settings, sites/branches/employees edit forms render read-only with Save disabled while `loaded` is false (the banner explains why).
4. **Fake controls deleted** (component + handler + now-unused i18n keys in en and fr):
   audit "open target" (`audit-screen.tsx:139`); alert call/message (`alerts-screen.tsx:158`); live-board call (`live-board-screen.tsx:109`) and "remind" bulk toast; employee-profile call/message/email (`employees/profile/profile-screen.tsx:66`); record-drawer "open selfie" (`record-drawer.tsx:417`); settings logo upload (`settings/form-card.tsx:122`); profile photo upload (`profile/profile-screen.tsx:34`); SSO "test connection" (`settings/integrations.tsx:145`); sign-in "notify admin" (`sign-in-form.tsx:241`); invite decline/report/request-new-link (`invite-screen.tsx:88,118,124`); onboarding "save for later" (`onboarding-screen.tsx:172`); "book a demo" (`dashboard/new-company-view.tsx:130`); "contact sales" (`plans-screen.tsx:50`); done-step checklist toasts (`onboarding/steps/done-step.tsx:90`); add-record "files attached" (`add-record-dialog.tsx:123`); attendance saved views incl. "Paris late" (`attendance-screen.tsx:71,228,254`); branch-admin picker (`branches-screen.tsx:217`).
   Cosmetic but harmless (keep): site QR print (`site-qr-dialog.tsx:21`), "shared" info toast (`manage-tabs.tsx:51`), browser-side exports.
5. **Fields that don't persist, deleted**: settings company address, date/time format, week start, overtime rules, "ignore missing check-out" option, payroll export, SSO setup fields, extra SMS roles, webhook event "schedule published"; profile email, phone, time zone in "Edit details". (Exact field list confirmed against `/company` and `/me` PATCH schemas during implementation.)
6. **Hardcoded values → server values**: `PLAN_LIMIT` (`employees-screen.tsx:68`) uses the billing seat limit (`services/billing.ts`); when billing isn't loaded/permitted, no limit banner is shown.

## Approaches considered
- **Delete the code (chosen, Q10):** smallest, nothing fake shipped, git history keeps the UI for post-launch rebuilds.
- Hide behind a shared "not ready" flag: easier to switch back, but keeps fake code in the bundle and adds a concept. Rejected.
- Keep a dev-only demo mode behind an env flag: rejected by Q1.

## Left to the builder
- Exact empty-state wording per screen (reuse existing empty states where present; add translated ones where missing, en + fr).
- Banner wording (retry re-runs only the failed loaders).
- Order of work and commit granularity.

## Workflow after approval
1. Commit this design to `docs/superpowers/specs/2026-12-10-remove-admin-demo-data-design.md` (plan mode only allows this file now).
2. `superpowers:writing-plans` → implementation plan.
3. `superpowers:using-git-worktrees` → worktree on a branch off `integration/all-branches`.
4. Build with `superpowers:subagent-driven-development` (independent per-area tasks) or `executing-plans`.
5. `superpowers:finishing-a-development-branch`: local merge only, never push.
6. Tick PRODUCTION-CHECKLIST.md (1a, 1b items) and log INTEGRATION-STATUS.md; also mark its stale "Still demo-only" line resolved.

## Verification
- `cd admin && yarn typecheck && yarn lint && yarn i18n:check && yarn build` (or `make admin`).
- `grep -rn "@/data/" admin/src` shows only catalog imports; no `SEED_`, `EMPLOYEES`, `RECORDS`, `ADMIN_POOL`, `IDENTITY`, `Batiplus`, `Claire` left (`grep -rniE "batiplus|claire vasseur|seed_|admin_pool" admin/src` empty).
- Browser click-through against the local backend (`make dev` + seeded DB): sign in as owner, every nav screen shows real or empty data; stop the API and reload → the lasting load-failure banner appears, settings/users forms are locked; start the API, press Retry → data appears, banner clears, forms unlock; sign in as a branch manager and a site manager (seeded users) → they see exactly their own branch's / site's sites.
- Grep that none of the removed toast handlers remain (`grep -rn "toast" ` on the listed files).
