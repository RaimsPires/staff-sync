# Close the last 1b buttons and four 1c lost edits: design

## Intent
The production checklist (Step 1) says the dashboard must not show buttons that pretend to work, and must not silently lose edits. The remaining items are form fields the server never receives. For each one the user chose an honest UI over a new backend concept. The exception is the site break, which becomes a real saved site default.

## Decisions (user)
1. **Leave drawer "Notify the employee" switch:** remove it. The server always notifies the employee on approve, reject, request-changes and cancel (in-app plus push, respecting their own setting). Show the static line "{name} will be notified in the app". The toast always says notified.
2. **Sign-up wizard team step:**
   - remove CSV mode (upload, preview, template);
   - keep manual entry only, with the note "You can import a CSV from Employees after setup";
   - the finish screen counts only people actually created or invited.
3. **Site break minutes:** a saved site default, `default_break_min` (whole minutes 0–480, nullable). The site editor saves and loads it. The schedule form pre-fills its break from the selected site's default. It plays no part in calculations: pay uses the shift's `break_min`, as today.
4. **Employee editor:** remove the access and scope selects, and add the line "Dashboard access is managed in Users & roles" with a link to the users page.
5. **Custom role editor:** remove the data-scope section and its branch/site tree, and add the line "Scope is chosen when you give this role to someone".
6. **Employee editor:** remove leave policy and starting balances, and add the line "Leave balances follow each leave type's allowance; adjust them on the profile's Leave tab".

## Controller calls (provisional, user may override)
- **Attendance approve:**
  - the server already approves non-flagged records (`POST /attendance/bulk`, action `approve`);
  - `approveRecords` returns the server's `processed` count, and the toast shows it;
  - when the count is 0, or no selected row had a record, show "Nothing to approve".
- **PIN:**
  - the server keeps only a hash, so a PIN can only be shown once;
  - after create, show the one-time `badge_pin` from the create response if present;
  - if an edit switches an employee to "no smartphone" and they have no badge, call the existing issue-badge endpoint and show the PIN;
  - remove `pin` from the admin `Employee` type where nothing reads it.
- **Plan limit 20:** already fixed (`useSeatLimit`, 7184f30). Tick it only.

## Non-goals
- Role-level default scope.
- Assigning dashboard roles from the employee editor.
- Per-employee leave policies, carry-over and accrual logic.
- Server-side CSV import in the wizard.
- An option to skip notifying the employee.

## Anti-goals
- Any UI that still claims something happened (notified, invited, saved) when the server did nothing.
- Dropping a field that is still displayed elsewhere without replacing its source.
