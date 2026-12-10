# Legal & Status Pages, Site Guard, 1b Closure: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop site saves from wiping staff and managers, close the three open 1b items honestly, and ship public /terms, /privacy and /status pages linked from the admin and the mobile app.

**Architecture:**
- **Backend:** the site-list PUTs get extra permission checks and become scope-safe.
- **Admin:** the site editor only sends the lists it could load, the attention panel gates and words its actions to match the server, and a new public `(public)` route group serves the legal and status pages from next-intl messages.
- **Mobile:** opens the same URLs.

**Tech Stack:** FastAPI + SQLModel + pytest (backend), Next.js 16 + next-intl + zustand (admin), Expo + React Native (mobile).

**Spec:** `docs/superpowers/specs/2026-12-10-legal-status-and-1b-design.md`

## Global Constraints

- **Git:**
  - Work only on branch `feat/legal-status-and-1b` in this worktree.
  - Never push, force-push, rewrite history, or touch other branches.
  - Every commit ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- **Secrets:** never print them. Report a file and line only.
- **Admin:**
  - Every user-facing string lives in both `admin/messages/en.json` and `admin/messages/fr.json`.
  - `yarn i18n:check` and `yarn keys:check` must pass.
  - Gate: `make admin` (typecheck, lint, i18n, build).
  - There is no admin test runner.
- **Mobile:**
  - Strings go in `mobile/src/core/i18n/en.ts` and `fr.ts`.
  - Gate: `make mobile`.
- **Backend gate:** `make backend-test-isolated PYTEST_ARGS="<file or -k>"`.
- **Legal text:**
  - Draft, plain language, EU GDPR standard, plus a short Cameroon section (Law No. 2024/017 of 23 December 2024 on personal data protection, marked "[lawyer to verify citation]").
  - Placeholders exactly `[Company legal name]`, `[Registered address]`, `[privacy contact email]`.
  - Each page shows "Draft — last updated 10 December 2026" (fr: "Brouillon — dernière mise à jour le 10 décembre 2026").
- **Public routes:** `/terms`, `/privacy`, `/status` must load signed-out with no redirect (`admin/src/proxy.ts` matcher must not cover them).
- **Out of scope:** cookie banner, status history, CMS, creating shifts from alerts.

## Review Focus

1. **Owner (all perms) saves a site:** both PUTs are still sent, with full lists. Nothing regresses for the common case (Task 1, backend owner test, plus the admin manual check).
2. **Branch-scoped manager saves a site that has staff from another branch:** the out-of-scope links survive (Task 1 test `test_scoped_caller_keeps_out_of_scope_site_links`).
3. **Two employees with the same display name on one site:** both stay assigned after save (Task 1: map by employee id, not by name).
4. **API down while /status is open:** the page shows "couldn't reach", not a blank page or an unhandled promise (Task 3 manual check, API stopped).
5. **Leave drawer open for more than 5 minutes:** the attachment links still work (Task 2 refresh interval).

---

### Task 1: Site staff and manager guard

**Files:**
- Modify: `backend/src/staffsync/modules/sites/router.py:120-138` (the `put_managers` and `put_employees` routes)
- Modify: `backend/src/staffsync/modules/sites/service.py:101-111` (`set_employees`)
- Test: `backend/tests/test_site_members.py` (create)
- Modify: `admin/src/features/sites/site-editor.tsx` (Form `assigned`, init ~line 96, save ~line 190, managers/employees sections ~lines 288-310)

**Interfaces:**
- Produces:
  - `PUT /sites/{id}/employees` now needs `sites.manage` + `employees.view`.
  - `PUT /sites/{id}/managers` now needs `sites.manage` + `users.manage`.
  - Both return 403 otherwise.
  - `set_employees(ctx, site, employee_ids)` only deletes links whose employee is visible through `EmployeeRepository(ctx).scope(...)`.
- Consumes:
  - `require(...)` from the existing router. Check whether it accepts several perms. If not, add a second explicit check: raise the existing `Forbidden`/403 error class the codebase uses when `Perm.EMPLOYEES_VIEW not in ctx.permissions`, matching how other routes do it.
  - Admin side: `useAuth((s) => s.me?.permissions ?? [])` (`admin/src/store/auth`) and `setSiteMembers(siteId, { managerIds?, employeeNos? })` (`admin/src/services/org.ts:148`). When a key is omitted, that PUT is not sent.

- [ ] **Step 1: Write failing tests in `backend/tests/test_site_members.py`.**

  Use `signup_owner` and `seed_org` from `tests/helpers.py`. Sign in a second dashboard user with an invite → accept → login flow like `tests/test_chat.py:78-84`. Factor it into a local helper `async def dashboard_user(client, admin, mailbox, email, perms, scope_type="company", scope_ids=()) -> dict` that creates a custom role through `POST /roles {"name": ..., "permissions": perms}` and returns auth headers.

  ```python
  async def test_put_employees_needs_employees_view(client, mailbox):
      # role perms: ["sites.view", "sites.manage"]; a site with one assigned employee (make_employee)
      # PUT /sites/{site}/employees {"ids": []} as that user -> 403
      # owner GET /sites/{site} still lists the employee
  async def test_put_managers_needs_users_manage(client, mailbox):
      # owner sets a manager first; role ["sites.view", "sites.manage", "employees.view"]
      # PUT /sites/{site}/managers {"ids": []} -> 403; owner still sees the manager
  async def test_owner_can_still_replace_both_lists(client, mailbox):
      # owner PUT employees [] -> 200 and the list is empty; PUT managers [] -> 200
  async def test_scoped_caller_keeps_out_of_scope_site_links(client, mailbox):
      # two branches; site S in branch A; employee X (branch A) and Y (branch B) both linked to S
      # role with sites.manage + employees.view, scope_type "branches", scope_ids [A]
      # PUT /sites/S/employees {"ids": [X]} -> 200; owner sees S still linked to X and Y
  ```

  Read `seed_org` and `make_employee` for how to make a second branch and link an employee to a site. Adapt the setup to what the API exposes. The assertions above are fixed.

- [ ] **Step 2: Run the tests and see them fail.**

  Run: `make backend-test-isolated PYTEST_ARGS="tests/test_site_members.py"`
  Expected: the three permission and scope tests FAIL (200 instead of 403, or Y removed). The owner test passes.

- [ ] **Step 3: Implement the backend change.**

  Add the two permission checks to the routes. In `set_employees`, build the set of employee ids the caller can see among the current links: run `EmployeeRepository(ctx).scope(select(Employee.id).where(Employee.id.in_(current)))` (import from `staffsync.modules.employees.service`; watch for circular imports and import inside the function if needed). Delete only links whose employee is in that visible set. Adds stay as they are.

- [ ] **Step 4: Run the tests and see them pass.**

  Run: `make backend-test-isolated PYTEST_ARGS="tests/test_site_members.py tests/test_auth_org.py tests/test_security_matrix.py"`
  Expected: all PASS. If `test_security_matrix` lists route permissions, update its expectation for the two routes.

- [ ] **Step 5: Change the admin site editor.**
  - `Form.assigned` holds employee **ids** (`ManagedEmployee.id`, the "E-001" number that `setSiteMembers` takes as `employeeNos`), not names.
    - Init from `employees.filter(e => e.siteIds.includes(site.id)).map(e => e.id)`.
    - The checkbox list toggles `e.id`.
    - Send `employeeNos: f.assigned`.
  - `const perms = useAuth((s) => s.me?.permissions ?? [])`, then:
    - `canStaff = perms.includes("employees.view")`
    - `canManagers = perms.includes("users.manage")`
  - Without `canStaff`, don't render the employees section and leave `employeeNos` out of `setSiteMembers`. Without `canManagers`, don't render the managers picker and leave `managerIds` out.
  - The saved site's `employees` count stays `site?.employees` when the staff section is hidden.

- [ ] **Step 6: Run the admin checks.**

  Run: `make admin`
  Expected: exit 0.

- [ ] **Step 7: Commit.**

  ```bash
  git add backend/src/staffsync/modules/sites backend/tests/test_site_members.py admin/src/features/sites/site-editor.tsx
  git commit -m "sites: staff and manager lists need employees.view / users.manage and keep out-of-scope links"
  ```

---

### Task 2: Leave attachments and attention-panel honesty

**Files:**
- Modify: `admin/src/features/leave/leave-drawer.tsx:45-53,151-157`
- Modify: `admin/src/features/dashboard/attention-panel.tsx:118-176`
- Modify: `admin/src/services/alerts.ts:116` (`notifyAlertManagers`)
- Modify: `admin/messages/en.json`, `admin/messages/fr.json` (namespace used by `attention-panel`'s `t` and by the leave drawer's `t`)

**Interfaces:**
- Produces: `notifyAlertManagers(id: string): Promise<number>`, which returns the server's `sent`. Check the backend response shape at `alerts/router.py:136-144`. It is `{sent}`.

- [ ] **Step 1: Change the leave drawer.**
  - Replace `.catch(() => undefined)` on `loadLeaveAttachments` with a state `filesError` set to true on failure. When it is true, render one line with a new key `attachmentsFailed` (en "Couldn't load the attachments. Close and reopen to try again.", fr "Impossible de charger les pièces jointes. Fermez puis rouvrez pour réessayer.").
  - While mounted and `r.attachment` is true, re-run `loadLeaveAttachments` every `240_000` ms (`setInterval`, cleared on unmount or `r.id` change), because the presigned links expire after 300 s.

- [ ] **Step 2: Change the attention panel.**
  - Remind: show it only when `perms.edit`. Its run checks the number returned by `remindRecords`. When it is 0, show the toast `t("nobodyToRemind")` (en "No one to remind", fr "Personne à relancer"), and don't call `markHandled`.
  - Notify: show it only when `perms.review`. When `sent === 0`, toast `t("uncov.noManagers")` (en "No managers on this site to notify", fr "Aucun responsable sur ce site à prévenir"), and don't call `markHandled`.
  - Unscheduled add/reject: gate on `perms.review`, not `perms.edit`.
  - Change the en/fr values of `unsched.add` to "Accept check-in" / "Accepter le pointage", and `unsched.added` to "{name}'s check-in accepted" / "Pointage de {name} accepté". Change the reason string to "Accepted from the dashboard".
  - Keep the leave approve flow as it is.

- [ ] **Step 3: Run the admin checks.**

  Run: `make admin && (cd admin && yarn keys:check)`
  Expected: exit 0.

- [ ] **Step 4: Commit.**

  ```bash
  git add admin/src/features/leave/leave-drawer.tsx admin/src/features/dashboard/attention-panel.tsx admin/src/services/alerts.ts admin/messages
  git commit -m "admin: attention panel gates and messages match the server; leave attachments refresh and report failures"
  ```

---

### Task 3: Public legal and status pages (admin)

**Files:**
- Create:
  - `admin/src/app/(public)/layout.tsx` (centred article shell: logo + `brand` from `Auth`, `AuthToolbar` from `@/features/auth/auth-toolbar` for the language and theme switcher, footer links to the three pages)
  - `admin/src/app/(public)/terms/page.tsx`
  - `admin/src/app/(public)/privacy/page.tsx`
  - `admin/src/app/(public)/status/page.tsx`
  - `admin/src/features/legal/legal-article.tsx` (server component rendering a `Legal.<doc>` namespace)
  - `admin/src/features/legal/status-check.tsx` (client component)
- Modify:
  - `admin/messages/en.json`, `fr.json` (new `Legal` namespace)
  - `admin/src/app/(auth)/sign-in/page.tsx:40-42`
  - `admin/src/features/auth/invite-screen.tsx:218`
  - `admin/src/features/onboarding/steps/account-step.tsx:116`
  - `admin/src/proxy.ts` (only if its matcher would catch these paths)

**Interfaces:**
- Produces:
  - Routes `/terms`, `/privacy`, `/status`.
  - The message namespace `Legal` with:
    - `draftNote`;
    - `terms.title`, `terms.sections[]` and `privacy.title`, `privacy.sections[]`, where each section is `{heading, body[]}` paragraphs (read with `t.raw`);
    - `status.title`, `status.ok`, `status.problem`, `status.unreachable`, `status.checkedAt`, `status.retry`, `status.checking`;
    - `nav.terms`, `nav.privacy`, `nav.status`.

  If `scripts/check-keys.mjs` or `check-i18n.mjs` rejects arrays, use numbered keys (`s1Heading`, `s1Body`, …) instead. Check both scripts first.

- [ ] **Step 1: Write the `Legal` messages in en and fr.**

  Cover every section the spec lists for Terms and Privacy, using the exact placeholders and draft line from Global Constraints. The privacy data list must name:
  - name, email and phone;
  - check-in/out times;
  - GPS position and geofence distance at check-in;
  - selfie photos;
  - device info;
  - leave requests and attachments;
  - chat messages;
  - audit logs;
  - retention set by the employer between 30 and 3650 days;
  - sub-processors as placeholders: `[hosting provider]`, `[email/SMS provider]`, Stripe (billing), `[error monitoring, e.g. Sentry]`.

  The French is a real translation, not English.

- [ ] **Step 2: Build the layout and the terms/privacy pages.**

  The pages are server components that use `getTranslations("Legal")`, with `generateMetadata` titles. Use the same typography tokens as the auth pages (`text-text`, `text-text-3`, `bg-surface`). Keep the line length readable (max-w ~720px).

- [ ] **Step 3: Build the status page.**

  `status-check.tsx` is a client component. On mount and on "Check again", it fetches `apiOrigin + "/health/ready"` with `cache: "no-store"` and a 5 s `AbortController` timeout, where `apiOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/api\/v1\/?$/, "")`. Outcomes:
  - 200 → `ok`;
  - any other response → `problem`;
  - fetch throws or times out → `unreachable`.

  Show `checkedAt` with the local time. Confirm the API's CORS allows the admin origin for `/health/ready`. If it doesn't, report it as a concern rather than changing CORS.

- [ ] **Step 4: Replace the dead links.**
  - **sign-in footer:** `next/link` to `/privacy`, `/terms`, `/status`, same tab.
  - **invite-screen:** link "terms" to `/terms` and add `{t("and")}`-style text plus a privacy link to `/privacy`. Add any missing keys to the namespace that screen uses, in both locales.
  - **account-step:** `/terms` and `/privacy` open in a new tab (`target="_blank" rel="noreferrer"`).

- [ ] **Step 5: Verify.**
  - Run `make admin && (cd admin && yarn keys:check)`. Expected: exit 0, and the build output lists `/terms`, `/privacy`, `/status`.
  - Run `grep -rn 'href="#"' admin/src`. Expected: no hits in sign-in, invite-screen or account-step.

- [ ] **Step 6: Commit.**

  ```bash
  git add admin
  git commit -m "admin: public terms, privacy and status pages, linked from sign-in, invite and sign-up"
  ```

---

### Task 4: Mobile legal links

**Files:**
- Modify:
  - `mobile/src/features/profile/settings-screen.tsx:205-232` (after the privacy row)
  - `mobile/src/core/i18n/en.ts`, `fr.ts`
  - `mobile/src/features/auth/login-screen.tsx` (footer, only if it already has a footer area)
- Create: `mobile/src/core/config/web-url.ts`, or put it next to the existing `EXPO_PUBLIC_API_URL` read in `mobile/src/data/http/client.ts`, whichever fits the codebase. It exports `WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? "http://localhost:3000"`.
- Env:
  - add `EXPO_PUBLIC_WEB_URL=http://localhost:3000` to `mobile/.env` only if that file is tracked by git (`git ls-files mobile/.env`);
  - always document it in `mobile/README.md` or the existing env docs, wherever `EXPO_PUBLIC_API_URL` is documented (grep for it).

- [ ] **Step 1: Add the settings rows.**

  Add two `styles.listRow` Pressables, "Terms of service" / "Conditions d'utilisation" and "Privacy policy" / "Politique de confidentialité". They call `Linking.openURL(\`${WEB_URL}/terms\`)` and `/privacy`, the same pattern as the support row at line 234.

- [ ] **Step 2: Add the login screen footer links.**

  Add the same two links if the screen already has a footer area. Otherwise skip, and say so in the report.

- [ ] **Step 3: Verify.**

  Run: `make mobile`
  Expected: exit 0. If jest snapshots cover the settings screen, update them.

- [ ] **Step 4: Commit.**

  ```bash
  git add mobile
  git commit -m "mobile: terms and privacy links open the public pages"
  ```

---

### Task 5: Checklist and status docs

**Files:**
- Modify: `PRODUCTION-CHECKLIST.md`, `INTEGRATION-STATUS.md`

- [ ] **Step 1: Update `PRODUCTION-CHECKLIST.md`.**
  - **Step 0:** tick "Give the real Terms, Privacy and Status URLs" and rewrite it as built (draft) at `/terms`, `/privacy`, `/status`, with the Task 3 commit hash. Add three open items:
    - "Have a lawyer review /terms and /privacy and fill [Company legal name], [Registered address], [privacy contact email] and the sub-processors";
    - "Set PUBLIC_API_URL in prod (local-storage file links use it)";
    - "Set EXPO_PUBLIC_WEB_URL for mobile builds".
  - **Step 4 (stores):** add "Store privacy-policy URL = <dashboard>/privacy".
  - **1b:** tick these with commit hashes and one line of evidence each:
    - "Resend invitation" (already real: `POST /users/{id}/resend-invite`, test `test_resending_an_invitation_replaces_the_old_link`);
    - "Leave attachment viewer" (Task 2);
    - "Dashboard attention panel actions" (Task 2).
  - **1c:** tick the custom-role site staff wipe (Task 1). Add an open item: "`POST /employees/{id}/invite` re-sends to already-active employees (no state check)".

  Get the hashes with `git log --oneline integration/all-branches..HEAD`.

- [ ] **Step 2: Update `INTEGRATION-STATUS.md`.**

  Add a dated entry (2026-12-10) summarising the four tasks, in the style of the existing entries.

- [ ] **Step 3: Commit.**

  ```bash
  git add PRODUCTION-CHECKLIST.md INTEGRATION-STATUS.md docs/superpowers
  git commit -m "docs: legal/status pages, site guard and 1b items ticked"
  ```
