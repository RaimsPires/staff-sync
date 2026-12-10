# Publish gate, leave on new shifts, site managers, re-invite guard: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** close the 1d items (publish conflicts, approved leave on new shifts, site-manager role skipped) and the 1c items (branch_admin can't set managers, silent kept staff, re-invite of active employees).

**Architecture:**
- Backend rule changes in `schedules/service.py`, `sites/service.py`/`router.py` and the employee invite route, each with pytest coverage.
- Admin changes route every publish through the conflicts gate, add the manager picker and locked staff, and hide re-invite.

**Tech Stack:** FastAPI + SQLModel (backend); Next.js 16 + next-intl + zustand (admin).

**Spec:** `docs/superpowers/specs/2026-12-10-publish-gate-and-site-managers-design.md`

## Global Constraints
- Error conventions:
  - `Conflict(msg, code=...)` → 409;
  - `Forbidden(msg, code=...)` → 403;
  - `ValidationFailed` → 400 `VALIDATION`;
  - `BusinessRule` → 422 (`backend/src/staffsync/core/errors.py`).
- New codes, exact spellings: `HAS_OTHER_ROLE` (409), `ALREADY_ACTIVE` (409). Reuse `PRIVILEGE_ESCALATION` via `_cannot_exceed` (`backend/src/staffsync/modules/users_roles/service.py:71`).
- `SITE_MANAGER` permission set: `backend/src/staffsync/modules/users_roles/catalog.py`.
- Every new user-visible string goes in `admin/messages/en.json` and `fr.json`; delete unused keys; `make admin` must pass.
- Backend tests: `make backend-test-isolated PYTEST_ARGS="..."`, using helpers from `backend/tests/helpers.py`. Example of a custom-role dashboard user: `dashboard_user()` in `backend/tests/test_site_members.py`.
- Never push. Never commit to main or integration. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus
- **Branch admin saving a site whose existing manager is an Owner:** the Owner isn't in the branch admin's employee-based picker, so must not be dropped from the managers PUT.
- **Making a Branch admin (or Owner) a site manager:** the link is added with no `HAS_OTHER_ROLE` error and no extra role.
- **Revoking leave after regeneration:** the shifts go back to `scheduled` (the existing `_set_shifts`). Regeneration of a published schedule must not flip leave-revoked shifts back to `on_leave`; it applies only currently approved leave.
- **Publish refused (409):** no success toast, the planner stays dirty, and the conflicts dialog opens. Publish anyway → success toast.
- **Re-invite for someone who logged in but still has `must_change_password`:** still allowed, and gets a fresh temporary password.

---

### Task 1: Backend: approved leave on regenerated shifts

**Files:**
- Modify: `backend/src/staffsync/modules/schedules/service.py`. In `regenerate` (~:155-189): when `s.status == "published"`, flush, then call `_apply_approved_leave(ctx, s)` before returning. In `publish` (~:216-233), remove the now-duplicate explicit call (keep the flush if it is needed elsewhere).
- Test: `backend/tests/test_schedule_leave.py` (new). Read `test_business_flows.py:79` (`test_schedule_conflicts_and_publish_gate`) and `:485` (`test_publishing_a_schedule_marks_shifts_inside_approved_leave_as_on_leave`) for how to create schedules, leave types, leave requests and approvals.

- [ ] **Step 1: Write the failing tests:**
  - `test_updating_a_published_schedule_keeps_approved_leave`: publish a recurring schedule for one employee; approve leave on two future days; PATCH the schedule so regenerate recreates or changes shifts (e.g. change start time). The shifts on the leave days are `on_leave`, and the others are `scheduled`.
  - `test_publish_gate_reports_leave_and_holiday`: approved leave on a day inside a draft schedule → publish without confirm → 409 `SCHEDULE_CONFLICTS`, with a conflict whose code is `ON_LEAVE`. If adding a holiday to the branch calendar is practical through the API, assert `HOLIDAY` the same way; if not, say so in the report.
- [ ] **Step 2: Run** the tests and confirm they fail for the right reason. (If the update test already passes because update itself re-applies leave, report that, and find a path that does fail: restore, or the horizon extension in `workers/tasks.py:149`.)
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the new tests plus `tests/test_business_flows.py`. Expected: PASS.
- [ ] **Step 5: Commit:** `schedules: shifts created after publish start on leave when leave is approved`.

### Task 2: Admin: every publish goes through the conflicts gate

**Files:**
- `admin/src/services/schedule.ts`:
  - `publishSchedules` (~:76-103) and its callers at ~:195 (create form with publish), ~:212 (`createShifts`) and ~:251-254 (planner publish, which ignores notify) now pass `confirm=false`;
  - the planner path passes the dialog's `notify`;
  - the result (published or not) is returned to the callers.
- `admin/src/store/schedule.ts` (~:84-87): `publish` awaits and returns the boolean, and clears `dirty` only on true.
- `admin/src/features/schedules/schedules-screen.tsx` (~:415-416): the success toast shows only when publish returns true.
- `admin/src/services/employee-profile.ts` (~:163, `saveSchedule`): use the gate. Its caller shows success only when it is accepted.
- **Conflicts dialog:** `admin/src/features/schedules/publish-conflicts-dialog.tsx` is fed by `admin/src/store/publish-conflicts.ts` and is mounted only in schedules-screen. Make it reachable from the employee profile and from the create-schedule modal, whichever is simpler: mount it once in the admin layout and remove the schedules-screen mount, or mount it where each caller lives. "Publish anyway" (`publishDespiteConflicts`, ~:96-103) must work for every caller and show the success toast.
- `admin/src/services/onboarding.ts:118` keeps `confirm=true` (the onboarding seed); leave it alone.

**Interfaces:**
- Produces: `publish(...) => Promise<boolean>` from the store and service; `publishDespiteConflicts` keeps its contract.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `grep -rn "confirm_conflicts\|publishSchedules(" admin/src`. The only `true` left is onboarding.
- [ ] **Step 3:** Run `make admin`. Expected: pass.
- [ ] **Step 4: Commit:** `schedules: every publish shows conflicts first; success only after the server accepts`.

### Task 3: Backend: site managers rules

**Files:**
- `backend/src/staffsync/modules/sites/router.py` (~:120): `put_managers` requires `Perm.SITES_MANAGE` only.
- `backend/src/staffsync/modules/sites/service.py`:
  - `set_managers` (~:62-74), used by both PUT and create (~:145):
    - call `_cannot_exceed(ctx, SITE_MANAGER)` first, but only when `user_ids` changes the set, so saving an unchanged list never 403s; a create with an empty list doesn't call it;
    - for each newly added uid, check company membership: a `UserRole` in `ctx.company_id`, or an `Employee` in the company with `user_id == uid`. If not a member, raise `ValidationFailed("Unknown manager")`;
    - apply the `HAS_OTHER_ROLE` rule from the spec to newly added uids before any write. Compute the union of their roles' permissions in this company. If it covers `SITE_MANAGER`, add the link without a role. If they have any other role, raise `Conflict(..., code="HAS_OTHER_ROLE")`. If they have no role, grant or extend as today.
  - `_sync_manager_role` (~:77-98): adjust it to match. The `elif not rows` silent skip goes away, replaced by the explicit rule.
- Tests: update `backend/tests/test_site_members.py::test_put_managers_needs_users_manage`, which no longer holds. Rename it, for example to `test_put_managers_needs_site_manager_powers`: a custom role with `sites.view` + `sites.manage` + `employees.view` but without the SITE_MANAGER permissions → 403 `PRIVILEGE_ESCALATION`, and the managers are unchanged.
- New tests (in the same file or `test_site_managers.py`):
  - `test_branch_admin_can_set_site_managers`: invite a user with the `branch_admin` system role scoped to the seeded branch; they PUT managers with an employee's `user_id` → 200, and that employee now has a `site_manager` UserRole scoped to the site (check via `/users` as owner, or by the effect).
  - `test_manager_must_belong_to_company`: a random uuid → 400 `VALIDATION`.
  - `test_viewer_cannot_be_made_site_manager`: invite a viewer (system role `viewer`, company scope); owner PUTs managers `[viewer_user_id]` → 409 `HAS_OTHER_ROLE`.
  - `test_owner_link_added_without_extra_role`: owner PUT `[owner_id]` → 200, and the owner still has exactly one role.
  - `test_create_site_with_managers_is_guarded`: a custom role with `sites.manage` but not the SITE_MANAGER permissions, POSTing `/sites` with `manager_ids` → 403 `PRIVILEGE_ESCALATION`.

**Interfaces:**
- Produces:
  - error codes `HAS_OTHER_ROLE` (409) and `PRIVILEGE_ESCALATION` (403) on `PUT /sites/{id}/managers` and `POST /sites`;
  - the route permission is now `sites.manage` only.

- [ ] Steps: write the tests (RED), implement, then run `tests/test_site_members.py`, the new tests, `tests/test_security_matrix.py` and `tests/test_auth_org.py` (GREEN), then commit `sites: branch admins may set managers; refuse a manager whose other role would leak powers`.
- If `tests/test_security_matrix.py` encodes the old `users.manage` requirement, update it and say so in the report.

### Task 4: Admin: manager picker for branch admins; locked out-of-scope staff

**Files:**
- `admin/src/features/sites/site-editor.tsx` and `site-detail.tsx` (ManagersTab):
  - `canManagers` = holds `sites.manage` and every SITE_MANAGER permission. Mirror the backend list in `admin/src/lib/permissions.ts` or `access-catalog.ts` if the admin already has a catalog of system role permissions; find it before adding one.
  - Candidates: the users list when `canLoadUsers(perms)` (`admin/src/lib/permissions.ts:25`), otherwise employees with a `user_id`. Map `user_id` onto the admin employee type in `admin/src/services/org.ts` (`ApiEmployee`/`toEmployee`).
  - Hold managers as **user ids**, seeded from the site's `managers[].user_id`. Stop matching by name (that was a parked minor from an earlier batch). Saving sends the ids. Managers who aren't in the candidate list stay, shown by the name from `site.managers`.
  - Remove the "skip the managers PUT when a name fails to map" workaround, since ids make it unnecessary.
  - On 409 `HAS_OTHER_ROLE` or 403 `PRIVILEGE_ESCALATION`, show a specific toast (new keys). Check how the admin surfaces API error codes (`admin/src/lib/api.ts` / `api-client.ts`) and reuse that.
- **Staff checkboxes** (site-editor): find how the admin knows the viewer's scope (`/me` → `me.scope`, or `useAccess`). If the viewer is branch-scoped, i.e. has branch ids and is not company-wide, an assigned employee whose home branch isn't in those ids is rendered checked and disabled, with the hint key "From another branch — ask its admin". Company-wide viewers, and viewers scoped only to sites, get no locks (this matches the backend `_removable_links`).
- i18n en and fr.

- [ ] Steps: implement; run `make admin`; commit (one commit per area is fine).

### Task 5: Re-invite guard (backend + admin)

**Files:**
- `backend/src/staffsync/modules/employees/router.py` (~:149-155) or `employees/service.py` `resend_invite` (~:215-226): if `emp.status == "active"` and the linked user is not `must_change_password`, raise `Conflict("Employee already active", code="ALREADY_ACTIVE")`.
- Test in `backend/tests/` (an existing employee test file, or a new `test_employee_invite.py`):
  - `test_invite_refused_for_active_employee`: make an employee, then activate them as the existing tests do (a mobile login, or set the status through the flow; look for how tests reach `active`, e.g. `auth/service.py:376-378`) → 409 `ALREADY_ACTIVE`;
  - `test_invite_allowed_while_temp_password_pending`: active but `must_change_password` → 200;
  - an invited (not yet active) employee → 200.
- Admin: find the "Send invitation" / "Resend invite" action for employees (`grep -rn "invite" admin/src/features/employees admin/src/services/org.ts admin/src/services/employee-profile.ts`). Hide or disable it when the employee status is active, and show a specific toast on 409 `ALREADY_ACTIVE`. i18n en and fr.

- [ ] Steps: tests (RED), implement, GREEN plus `make admin`, then commit `employees: don't re-invite active employees`.

### Task 6: Docs

**Files:** `PRODUCTION-CHECKLIST.md`, `INTEGRATION-STATUS.md`.

- [ ] Tick, with a short note and commits:
  - 1d "Publishing a schedule sends `confirm_conflicts: true`…";
  - 1d "Approved leave overlapping a draft shift…";
  - 1d "Backend: site-manager role is skipped…";
  - 1c "The branch_admin system role can no longer set site managers…";
  - 1c "A branch-scoped user who unticks another branch's employee… silent no-op";
  - 1c "`POST /employees/{id}/invite` re-sends to already-active employees".
- [ ] Add open lines:
  - 1c: "Changing a site manager's role in Users & roles deletes their site_manager role while their site links stay";
  - plus any follow-ups the controller passes on.
- [ ] Add a 2026-12-10 entry to INTEGRATION-STATUS.md.
- [ ] Commit `docs: publish gate and site managers batch ticked`.
