# Publish gate, leave on new shifts, site managers, re-invite guard: design

## Intent
These are production-checklist items in Step 1 (1c and 1d), where the product gives wrong business results or silently does something other than what the user asked:
- schedules published over leave, holiday or overlap conflicts without the manager seeing them;
- shifts created later ignoring approved leave, which produces false no-show alerts;
- site managers silently not getting their powers;
- branch admins unable to set site managers;
- staff links silently kept;
- invitations re-sent to people who are already active.

## Decisions (user)
1. **Making someone a site manager**, using the union of permissions across all of the target user's roles in this company:
   - if their roles already include every permission in `SITE_MANAGER` (e.g. Owner, Branch admin), add the SiteManager link only, with no extra role (today's behaviour);
   - otherwise, if they hold any other role, refuse with 409, code `HAS_OTHER_ROLE` (message: they already have another role; change it in Users & roles first). Why: the server merges roles into one permission set over one combined scope, so adding site-manager powers to a company-wide role would leak them to every site;
   - otherwise (no dashboard role), grant the `site_manager` role scoped to this site, or extend its scope, as today.
2. **Branch admins may set site managers**, with guards:
   - `PUT /sites/{id}/managers` needs `sites.manage` only;
   - the caller must hold every `SITE_MANAGER` permission (403 `PRIVILEGE_ESCALATION` otherwise, reusing `_cannot_exceed`);
   - every user id must belong to this company (a UserRole in the company, or an Employee in the company linked to that user); otherwise it is a validation error;
   - the same rules apply to `manager_ids` on `POST /sites`;
   - in the admin, people who can't load the users list pick managers from the employees list (employees that have a `user_id`). Existing managers not in the picker are kept, because the editor works in user ids taken from the site's managers.
3. **Kept staff:** in the site editor, employees whose home branch is outside the viewer's branch scope are shown ticked and locked, with the hint "From another branch — ask its admin". This changes only the admin; the server rule (`_removable_links`) stays.

## Controller calls
- **Publish:**
  - every admin publish path uses `confirm_conflicts: false` and shows the existing conflicts dialog on 409 `SCHEDULE_CONFLICTS`;
  - the success toast and the clearing of "unsaved" state happen only after the server accepts;
  - the publish dialog's notify choice is sent.
- **Leave:** whenever shifts of a published schedule are created or reactivated (`regenerate`), shifts inside approved leave become `on_leave`.
- **Re-invite:**
  - `POST /employees/{id}/invite` returns 409 `ALREADY_ACTIVE` when the employee's status is `active` and their user doesn't still have to change a temporary password;
  - the admin hides or disables the invite action for active employees and shows the message if the 409 comes back.
- **Not fixed now:** `change_roles` deletes a `site_manager` UserRole while the SiteManager links stay. This is logged on the checklist.

## Non-goals
- Per-role scoped permissions.
- The day-of-month model and fixed demo dates.
- A dedicated "assignable users" endpoint.

## Anti-goals
- Any path that publishes over conflicts without showing them.
- Any change that widens a user's permissions beyond what the caller holds.
- Any success message shown before the server accepts.
