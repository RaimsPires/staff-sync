# Close every open 1c and 1d item: design

## Intent
Production checklist Step 1 requires no lost or misreported edits (1c) and no wrong business results (1d). This batch closes every remaining line in both sections.

## Decisions (user)
1. **Dates:** attendance history and the dashboard date picker cover a rolling 31 days ending today, crossing month ends.
   - Attendance presets: today, yesterday, 7 days, 30 days.
   - Custom ranges and the picker stay inside the window.
2. **All screens move to real ISO dates** (`YYYY-MM-DD`, site-local). `DEMO_TODAY`, `DEMO_YEAR` and `DEMO_MONTH` are deleted. No screen may break on the 1st of a month or only work in October 2026.
3. **Changing the role of, or revoking, someone who manages sites:**
   - if the new role's permissions cover every `SITE_MANAGER` permission, or the new role is `site_manager` (its scope is then their managed sites), the manager links stay;
   - otherwise the change is refused with 409 `MANAGES_SITES` and the site ids/names ("remove them as manager of these sites first");
   - revoke is refused the same way while they manage any site.
4. **Old manager links without powers:**
   - a read-only script `backend/scripts/report_site_manager_gaps.py` and a `make` target list each SiteManager link whose user has no `site_manager` role and whose roles don't cover `SITE_MANAGER`, with company, site and current roles;
   - nothing is changed automatically.

## Controller calls
- **Revoke and restore:**
  - add a nullable `CompanyMember.dashboard_revoked_at` (migration 0007), set by revoke and cleared by restore;
  - revoked people who are still employees keep listing as `revoked`;
  - Restore works for them.
- **Failed optimistic write:**
  - roll back only what that write changed, using the previous values recorded before the optimistic set;
  - never reload everything for a single-field failure;
  - schedule writes reload only when no other write is in flight.
- **Reload after a successful write goes through `track(...)`**, so a failed reload shows in the load-error banner and never reports the save as failed:
  - site members;
  - site create;
  - saved reports;
  - leave decisions;
  - schedule create and publish.
- **Editing a site:** awaits the server before saying "updated". Quick toggles stay optimistic, with the targeted rollback.
- **Create schedule and publish (planner modal and employee profile):**
  - once the create succeeds, nothing throws;
  - a publish failure is reported ("saved as a draft; publishing failed") and the modal closes.
- **Employee profile:**
  - drafts show a "Draft — not published" badge;
  - saving an edited draft also publishes it through the conflicts gate.
- **Plans** without `billing.manage`: read-only, with no lock hint and no checkout buttons.
- **Company switch:** `loadBalances`, `loadLeaveDetail` and `loadConversations` drop results that land after it (`staleCheck`).
- **Mobile:** link opens report a failure with a toast.
- **Root layout:** no longer sends `Legal.terms`/`Legal.privacy` to client pages.
- **Missing check-out card:** viewers without `attendance.edit` get a "View" link to the record.
- **Employees CSV import:** shows each issued one-time kiosk PIN on its result step, with the warning that they won't be shown again.

## Anti-goals
- A success message before the server accepts.
- A failed reload reported as a failed save.
- A full reload that drops other pending edits.
- Any date logic that depends on the browser's day of month or on October 2026.
- Any role change that silently leaks or removes site-manager powers.
