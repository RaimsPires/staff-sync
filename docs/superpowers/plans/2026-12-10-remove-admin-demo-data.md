# Remove admin demo data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin never shows fake data or fake controls, load failures are visible and lock editing, and branch/site managers see exactly their real sites.

**Architecture:** Stores start empty; each loader in `loadMe()` reports success/failure to a new `load-errors` store that drives a lasting banner and per-store `loaded` flags that lock edit forms. Scoping reads all branch/site ids from `/me`. Fake controls and non-persisting fields are deleted outright.

**Tech Stack:** Next.js 16, React, zustand (+persist), next-intl (en/fr messages, `yarn i18n:check`), yarn v1.

**Spec:** `docs/superpowers/specs/2026-12-10-remove-admin-demo-data-design.md`

## Global Constraints
- Admin has no test runner (user decision Q9): every task verifies with `cd admin && yarn -s typecheck && yarn -s lint && yarn -s i18n:check` (`typecheck` runs `next typegen` first; a bare `tsc` fails on a fresh checkout), plus the grep/browser checks named in the task. `make admin` (adds `yarn build`) must pass at the end of every task that touches routes or i18n.
- Every user-visible string goes through next-intl with **both** `messages/en.json` and `messages/fr.json` (i18n:check enforces parity).
- Deleted controls also delete their now-unused message keys (en + fr).
- Keep catalogs: `JOB_TITLES`, `TIMEZONES*`, `DATE_FORMATS`, `NOTIF_*`, `WEBHOOK_EVENTS`, `TYPE_COLORS`, plan card copy (`SEED_PLANS`/`SEED_FEATURES` stay but are renamed only if trivial), `AUDIT_*`, `ACTION_TONES`, `data/live.ts` date exports (1d is out of scope).
- Work happens in a git worktree on branch `feat/admin-no-demo-data` off `integration/all-branches`. Never push.
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus
1. Browser with a persisted session from before this change (localStorage `staffsync-session` holding scope id `"pn"`/`"pd"`) → must not show empty screens; session store migrates (VERSION 3) to the scope granted by `/me`.
2. A branch manager granted **two** branches → sees the sites of both (not just the first).
3. API down while on the live board (10 s polling) → exactly one banner entry for that loader, not one per tick; it clears when polling succeeds again.
4. A loader skipped for lack of permission (e.g. no `billing.manage`) → no banner and no lock on unrelated forms.
5. Pressing Retry while the API is still down → banner stays (one entry), no duplicate entries, forms stay locked.
Each is pinned in the owning task's verification step below.

---

### Task 0: Workspace and spec

**Files:** Create `docs/superpowers/specs/2026-12-10-remove-admin-demo-data-design.md` (the design), `docs/superpowers/plans/2026-12-10-remove-admin-demo-data.md` (this plan).

- [ ] Create the worktree with superpowers:using-git-worktrees: branch `feat/admin-no-demo-data` from `integration/all-branches`; run `cd admin && yarn install --frozen-lockfile`.
- [ ] Write both docs; commit `docs: design and plan for removing admin demo data`.

### Task 1: Lasting load-failure banner (Q11)

**Files:**
- Create: `admin/src/store/load-errors.ts`, `admin/src/features/auth/load-error-banner.tsx`
- Modify: `admin/src/features/auth/auth-gate.tsx:32` (render banner next to `SyncErrorToaster`), `admin/src/services/auth.ts:59-83` (`loadMe`), `admin/src/features/auth/live-feed.tsx:28-31`, `admin/messages/en.json`, `admin/messages/fr.json`

**Interfaces — Produces:**
- `type LoadKey = "org" | "schedule" | "leaveTypes" | "leave" | "settings" | "billing" | "sessions" | "reports" | "users" | "today" | "history"`
- `useLoadErrors` store: `errors: Partial<Record<LoadKey, { retry: () => Promise<unknown> }>>`, `loaded: Partial<Record<LoadKey, boolean>>`
- `track(key: LoadKey, load: () => Promise<unknown>): Promise<void>` — runs `load`; on success sets `loaded[key]=true` and deletes `errors[key]`; on failure sets `errors[key] = { retry: () => track(key, load) }` (replacing, never stacking) and never throws.
- `isLoaded(key: LoadKey): boolean` selector hook `useLoaded(key)`.

- [ ] Implement the store and `track` in `store/load-errors.ts`.
- [ ] Replace every `.catch(() => undefined)` loader call in `loadMe()` with `await track("<key>", loadX)` (keep the permission `if`s: a skipped loader is neither loaded nor errored). `void loadSessions()` → `void track("sessions", loadSessions)`. In `live-feed.tsx` wrap the today/history loads in `track("today"| "history", …)`.
- [ ] `LoadErrorBanner`: renders nothing when `errors` is empty; otherwise one persistent bar listing the failed areas by translated name (`loadErrors.title`: "Couldn't load {areas}." / fr "Impossible de charger {areas}.") and a `loadErrors.retry` button ("Retry" / "Réessayer") that awaits all `retry()`s; button disabled while retrying.
- [ ] Verify: global constraint checks pass. Browser (Review Focus 3, 5): sign in, stop the API (`docker stop` of nothing: just stop uvicorn), stay on /live 30 s → one banner, one entry for live data; press Retry while still down → still one entry; start API, Retry → banner gone.
- [ ] Commit `admin: lasting banner for failed loads with retry`.

### Task 2: Lock edit forms until loaded (Q13)

**Files:** Modify the edit/save surfaces of settings (`admin/src/features/settings/*`), users & roles (`admin/src/features/users/*`), leave types in settings, sites/branches/employees forms (`admin/src/features/sites/*`, `admin/src/features/employees/*`), plus en/fr messages.

**Interfaces — Consumes:** `useLoaded(key)` from Task 1. Mapping: settings + leave types forms → `"settings"` (and `"leaveTypes"`); users/roles → `"users"`; sites, branches, employees → `"org"`.

- [ ] For each form: when `!useLoaded(key)`, inputs are disabled and Save/Create/Delete buttons disabled, with a one-line hint `loadErrors.locked` ("Editing is off until this data loads." / fr "Modification impossible tant que ces données ne sont pas chargées.").
- [ ] Verify: checks pass. Browser (Review Focus 4): with API down after sign-in, Settings and Users show locked forms; a user without `billing.manage` still edits Settings normally after a successful load.
- [ ] Commit `admin: lock edit forms until their data has loaded`.

### Task 3: Real branch/site-manager scoping (Q12)

**Files:** Modify `admin/src/services/auth.ts:51-56`, `admin/src/store/session.ts`, `admin/src/lib/scope.ts`, `admin/src/lib/permissions.ts:15-30`, `admin/src/store/use-access.ts`, `admin/src/components/layout/scope-switcher.tsx`, `admin/src/components/layout/global-search.tsx` (only if they call changed signatures).

**Interfaces — Produces:**
- `type Grant = { branchIds: string[]; siteIds: string[] }`
- `accessFromMe(me: Me): { role: Role; scope: Scope; grant: Grant }` — all ids from `me.scope.branch_ids` / `site_ids` (null → `[]`); default scope = first branch / first site.
- Session store: adds `grant: Grant` (persisted), `hydrate(role, scope, grant)`; `VERSION = 3` with a migrate that drops a persisted scope whose id is `"pn"`/`"pd"` (Review Focus 1).
- `roleSiteIds(role: Role, org: Org, grant: Grant): string[]` — admin: all sites; branch: sites whose `branchId` ∈ `grant.branchIds`; site: sites whose id ∈ `grant.siteIds`. `resolve`, `isValidScope`, `effectiveSiteIds` take `grant` too.
- `DEFAULT_SCOPE` keeps only `admin: { kind: "company" }`; branch/site defaults come from the grant.
- Delete `IDENTITY`, `ROLE_BRANCH`, `ROLE_SITE`. `useAccess().me` = `/me` name/email, else `{ name: "", email: "" }`.

- [ ] Implement the above; fix all call sites until `tsc` passes.
- [ ] Verify: checks pass; `grep -rnE "ROLE_BRANCH|ROLE_SITE|IDENTITY|\"pn\"|\"pd\"" admin/src` empty. Browser (Review Focus 1, 2): sign in as a seeded branch manager and a site manager (`backend` seed users; if none has two branches, give one a second branch via Users & roles) → each sees exactly their sites; set localStorage `staffsync-session` scope to `{kind:"branch",id:"pn"}`, reload → screens show the granted scope.
- [ ] Commit `admin: scope branch and site managers to the branches and sites /me grants`.

### Task 4: Delete demo seeds; stores start empty

**Files:** Modify stores `admin/src/store/{data,employees,leave,sites,users,settings,plans,reports,schedule,profile}.ts`; delete demo exports in `admin/src/data/{records,employees,leave,sites,org,users,settings,plans,alerts}.ts` (delete whole files that hold only demo data); `admin/src/services/org.ts` (delete `clearDemoData`), `admin/src/services/auth.ts` (remove its call), `admin/src/features/employees/employees-screen.tsx:68` (`PLAN_LIMIT` → seat limit from the plans/billing store; no limit banner when unknown), `admin/src/features/auth/sign-in-form.tsx:354` + messages (prototype hint), `admin/src/features/alerts/alert-detail.tsx` (`FENCE_RADIUS`).

- [ ] Set every listed store's initial data to empty (`[]`, `null`, or a neutral settings object with empty company name/address); keep catalogs per Global Constraints.
- [ ] Delete the demo exports and files; fix imports until `tsc` passes; remove `clearDemoData`.
- [ ] Verify: checks + `yarn build` pass; `grep -rniE "batiplus|claire|vasseur|seed_(users|roles|sites|leave|hooks|keys|subscription)|ADMIN_POOL|RECORDS|HISTORY\b|LEAVE_REQUESTS|MANAGED_SITES|clearDemoData|PLAN_LIMIT|staffsync'" admin/src` returns only catalog hits you can justify. Browser: fresh company (sign up) → every screen shows empty states, no fake names.
- [ ] Commit `admin: delete the demo company; stores start empty`.

### Task 5: Delete fake controls (toast-only buttons)

**Files:** the components listed in design §4 (audit-screen, alerts-screen, live-board-screen incl. "remind" bulk, employees/profile/profile-screen, record-drawer, settings/form-card logo, profile/profile-screen photo, settings/integrations SSO test, sign-in-form notify-admin, invite-screen decline/report/request, onboarding-screen save-for-later, dashboard/new-company-view book-a-demo, plans-screen contact-sales, onboarding done-step checklist toasts, add-record-dialog file attach, attendance-screen saved views, branches-screen admin picker) + en/fr messages.

- [ ] Delete each control, its handler and its message keys. Keep `site-qr-dialog`, `manage-tabs` info toast, browser exports.
- [ ] Verify: checks + build pass; for each listed file, `grep -n "toast(" <file>` shows no toast for a removed action. Browser: the listed screens render without the controls and without layout gaps.
- [ ] Commit `admin: remove buttons that only pretended to work`.

### Task 6: Delete fields that don't persist (Q6)

**Files:** settings screens (company address, date/time format, week start, overtime rules, "ignore missing check-out" option, payroll export, SSO setup fields, extra SMS roles, "schedule published" webhook event), profile "Edit details" (email, phone, time zone), + en/fr messages.

- [ ] First confirm each field against the backend PATCH schemas (`backend/src/staffsync/modules/companies/schemas.py` for `/company`, `/me` update schema in `modules/auth` or `users`): delete only fields the server does not store; keep any that turn out to be stored.
- [ ] Delete them and their keys.
- [ ] Verify: checks + build pass; browser: change every remaining settings field, reload → all persisted.
- [ ] Commit `admin: remove settings and profile fields the server cannot store`.

### Task 7: Docs and final verification

- [ ] `make admin` green; full browser click-through from the design's Verification section.
- [ ] Tick in PRODUCTION-CHECKLIST.md: 1a items, 1b items covered (fake buttons), 1c "settings with no server field", "profile edit details", Step 5 "branch admins" note → hidden; add post-launch items for the hidden features (logo upload, selfie viewer, contact links, saved views, branch admins, extra settings fields). Log in INTEGRATION-STATUS.md; mark its stale "Still demo-only" and "Static demo data" lines resolved.
- [ ] Commit `docs: admin demo data removed; checklist updated`.
- [ ] Finish with superpowers:finishing-a-development-branch: merge into `integration/all-branches` locally (no push).
