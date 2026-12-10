# Close the last 1b buttons and four 1c lost edits: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:**
- Save a site's default break and pre-fill schedules from it.
- Make the leave drawer, sign-up wizard team step, employee editor, role editor and attendance approve stop claiming work the server never does.

**Architecture:**
- One small backend field: `sites.default_break_min`, with a migration.
- Everything else is admin-only removal or rewording, plus one honest count from an existing endpoint.

**Tech Stack:**
- FastAPI + SQLModel + Alembic (backend).
- Next.js 16 + next-intl + zustand (admin).

**Spec:** `docs/superpowers/specs/2026-12-10-close-1b-1c-batch-design.md`

## Global Constraints
- Every new user-visible string goes in both `admin/messages/en.json` and `admin/messages/fr.json`. `make admin` checks parity. Delete keys that become unused.
- Never commit to main or integration. Never push. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Admin verification: `make admin` (typecheck, lint, i18n, build) must pass.
- Backend tests: `make backend-test-isolated PYTEST_ARGS="<paths>"`.
- `default_break_min`: integer minutes, `ge=0, le=480`, nullable, the same bounds as the schedule `break_min` (`backend/src/staffsync/modules/schedules/schemas.py:16`).
- Do not change pay or attendance calculations.

## Review Focus
- **Site with no saved break (null):** the editor shows 30 and the schedule form pre-fills 30. Saving without touching the field writes 30, which is acceptable.
- **Schedule form when the user changes site:** the break follows the newly chosen site's default, but only if the user hasn't typed a break yet.
- **Bulk approve where every selected row is already approved, or has no record:** the toast says "Nothing to approve", never "Approved N".
- **Employee edit to "no smartphone" when issue-badge fails:** the employee save still counts as saved, and the badge failure is reported separately. Never claim a PIN that wasn't issued.
- **Role editor for an existing custom role:** opening and saving without changes must not show it as dirty now that scope is gone.

---

### Task 1: Site default break (backend + admin)

**Files:**
- Modify: `backend/src/staffsync/modules/sites/models.py:34-35` (add a field after `default_end`).
- Modify: `backend/src/staffsync/modules/sites/schemas.py`: `SiteBase` and `SiteUpdate` next to `default_start`/`default_end`. Check that the read schema exposes it, either by inheriting from `SiteBase` or by adding it explicitly.
- Create: `backend/src/staffsync/migrations/versions/20261210_0006_site_default_break.py` (revision `'0006'`, down_revision `'0005'`, adds a nullable Integer column `default_break_min` to `sites`). Follow the style of `20261028_0005_chat_edited.py`.
- Create: `backend/tests/test_site_break.py`.
- Modify: `admin/src/services/org.ts`: `siteBody` (~169-190) sends `default_break_min: hours.breakMinutes`; `toSite` (~91) maps `breakMinutes: s.default_break_min ?? 30`; add `default_break_min?: number | null` to the API site type.
- Modify: `admin/src/features/schedules/schedule-modal.tsx`:
  - initial `breakMin` comes from the first site's `breakMinutes`;
  - when `site` changes and the user hasn't edited `breakMin`, it follows the new site's `breakMinutes`.

**Interfaces:**
- Produces: the API field `default_break_min: int | None` on site create, patch and read. The admin `Site.hours.breakMinutes` already exists (no type change).

- [ ] **Step 1: Write failing tests** in `backend/tests/test_site_break.py`, using `signup_owner` and `seed_org` from `tests.helpers`:
  - `test_site_break_round_trips`: PATCH `/sites/{site_id}` with `{"default_break_min": 45}` → 200; GET → `default_break_min == 45`.
  - `test_site_break_defaults_to_null`: GET a seeded site → `default_break_min is None`.
  - `test_site_break_rejects_out_of_range`: PATCH with `481` → 422, and with `-1` → 422.
- [ ] **Step 2: Run** `make backend-test-isolated PYTEST_ARGS="tests/test_site_break.py"`. Expected: FAIL.
- [ ] **Step 3: Implement** the model field, schema fields (`Field(default=None, ge=0, le=480)`) and the migration. If the service copies fields explicitly on update, include the new one.
- [ ] **Step 4: Run** the same command plus `tests/test_site_members.py`, and `make backend-heads` if it exists (single migration head). Expected: PASS.
- [ ] **Step 5: Admin.** Apply the `org.ts` and `schedule-modal.tsx` changes, then run `make admin`. Expected: pass.
- [ ] **Step 6: Commit** with the message `sites: save a default break and pre-fill schedules from it`.

### Task 2: Honest forms (admin only)

**Files (read each before editing; line numbers are approximate):**
- **Attendance:**
  - `admin/src/services/attendance.ts:312-317`: `approveRecords` returns `Promise<number>`, the server `processed` count, or 0 when no ids were sent.
  - `admin/src/features/attendance/attendance-screen.tsx:107-115` (bulk) and `record-drawer.tsx:142` (single): the toast uses the returned count; when it is 0, show the new key `nothingToApprove`.
- **Leave:** `admin/src/features/leave/leave-drawer.tsx:45,122-127,243`:
  - remove the `notify` state and checkbox;
  - add a static muted line (new key, "{name} will be notified in the app.");
  - the toast always uses the notified wording.
- **Onboarding:**
  - `admin/src/features/onboarding/steps/team-step.tsx:12-13,30-45`: remove the CSV mode, `onCsv`, template and preview; add a note (new key, "You can import a CSV from Employees after setup.").
  - `admin/src/services/onboarding.ts:82`: drop the `mode` branch.
  - Wizard form state (`csvName`, `csvCount`, `csvRows`, `mode`) wherever it is defined.
  - `done-step.tsx:28` and `onboarding-screen.tsx:200`: the invited count is manual people only.
- **Employees:**
  - `admin/src/features/employees/employee-form-drawer.tsx`:
    - remove the access select, scope select, leave policy and balances (~23,26,56,142,235-249,314-327);
    - add two muted lines: "Dashboard access is managed in Users & roles." with a `next/link` to the users page (find its route in `admin/src/app`), and "Leave balances follow each leave type's allowance. Adjust them on the profile's Leave tab.".
  - `admin/src/features/employees/model.ts:128` and the form types: remove `policy`, `balances`, `access` and `scope`. Grep first: if `Employee.access` is read elsewhere (lists, filters, workspace picker), keep the field on `Employee` and remove it only from the form.
  - **PIN:**
    - grep `\.pin\b`;
    - after create, if the create result carries `badge_pin`, show it once in the drawer's success state or toast (new key "Kiosk PIN: {pin}. It won't be shown again.");
    - if an edit changes `hasSmartphone` from true to false and the employee has no badge, call the existing `issueBadge` from `admin/src/services/employee-profile.ts`. On success, show the PIN with the same key. On failure, the save still succeeds and a separate error toast says the badge wasn't issued (new key).
    - Remove `pin` from `Employee` if nothing else reads it.
- **Roles:**
  - `admin/src/features/users/role-editor.tsx:19-20,111,178-226` and `role-editor-screen.tsx`:
    - remove the data-scope radio and tree;
    - remove scope from validation and from the dirty check;
    - add a muted line (new key, "Scope is chosen when you give this role to someone.").
  - `admin/src/services/users.ts:27-34`: keep `scopeKey` only if a list or column still reads it for system roles. If a roles list shows "Company" for custom roles, show nothing (or "Set per person") instead.
- **i18n:** `admin/messages/en.json` and `fr.json`: add the new keys and delete unused ones (CSV, access and scope options, notify switch, data-scope labels).

**Interfaces:**
- Consumes: Task 1's `breakMinutes` (no interaction).
- Produces: `approveRecords(...) : Promise<number>`.

- [ ] **Step 1: Make the changes** above, one area at a time.
- [ ] **Step 2: Grep checks**, each with the expected result:
  - `grep -n "notify" admin/src/features/leave/leave-drawer.tsx`: no checkbox state left;
  - `grep -rn "csvCount\|csvRows\|onCsv" admin/src`: none;
  - `grep -n "scopeIds\|ROLE_SCOPES" admin/src/features/users/role-editor*.tsx`: none.
- [ ] **Step 3: Run** `make admin`. Expected: pass.
- [ ] **Step 4: Commit.** One commit per area is fine, for example `leave: drop the notify switch the server never read`.

### Task 3: Docs

**Files:** `PRODUCTION-CHECKLIST.md`, `INTEGRATION-STATUS.md`.

- [ ] **Step 1: Tick in PRODUCTION-CHECKLIST.md**, with a short note and commit hashes:
  - the 1b approve, notify and CSV items;
  - the 1c items for site break, the employee item (PIN, limit, access), leave types and custom role scope.
- [ ] **Step 2: Add Step 5 lines:**
  - "Give dashboard access from the employee profile";
  - "Per-employee leave policies and starting balances";
  - "Leave carry-over and accrual have no backend logic";
  - "No restore UI for deleted leave types";
  - "Leave type names are not separate in EN/FR (one name is written to both)".
- [ ] **Step 3: INTEGRATION-STATUS.md:**
  - add a 2026-12-10 entry summarising the batch;
  - correct the stale note near line 179 (non-flagged approve "returned processed: 0"), since it was fixed in 27f438a.
- [ ] **Step 4: Commit** with the message `docs: 1b/1c batch ticked`.
