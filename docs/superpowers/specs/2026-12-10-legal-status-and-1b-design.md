# Legal & status pages, custom-role site-staff guard, close the three open 1b items

## Context
These three items are what the production checklist still needs from the admin cleanup that was just merged:
- **Step 0:** the Terms, Privacy and Status links are `href="#"` on the sign-in, sign-up and invite screens. The app stores also require a privacy-policy link.
- **1c (data loss):** a custom role with `sites.manage` but not `employees.view` wipes a site's staff when it saves that site in the site editor (`PUT /sites/{id}/employees` with `[]`).
- **1b:** three items are still open: "Resend invitation", the leave attachment viewer, and the dashboard attention-panel actions. Recon shows all three already call real endpoints (details below), so the job is to confirm, close any small gaps, and tick them.

## Decisions (user, Q1–Q6)
- **Q1:** I draft plain-language Terms and Privacy, in en and fr, based on what StaffSync actually collects. Each page shows a "Draft — last updated <date>" line. A lawyer reviews before launch.
- **Q2:** a simple public live status page: it checks the API now and shows "All systems working" or "Having problems", plus the time it checked.
- **Q3:** the pages are public pages in the admin (`/terms`, `/privacy`, `/status`). They are linked from sign-in, sign-up and invite, and the mobile app links to the same URLs.
- **Q4:** the site editor hides and never sends the staff list for that role, **and** the server refuses to change site staff without `employees.view`.
- **Q5:** operator details are clearly marked placeholders: `[Company legal name]`, `[Registered address]`, `[privacy contact email]`. Filling them in stays a Step 0 item.
- **Q6:** written to the EU GDPR standard, with a short section for Cameroon's personal data protection law.

## What's true today (recon)
- **Resend invitation:** `users-table.tsx:85` → `services/users.ts:91` `POST /users/{id}/resend-invite` → `users_roles/service.py:235`. It expires the old links, issues a new token valid for 7 days, emails it, and issues a new temporary password if one is still in use. **Real.**
- **Leave attachments:** `leave-drawer.tsx:51,154` → `services/leave.ts:160` → `GET /leave/requests/{id}` (`leave/router.py:235`), which returns presigned URLs valid for 300 s. **Real** (pending the explorer's check of storage and CORS).
- **Attention panel** (`attention-panel.tsx`), every action calls the server:
  - clear flag → `reviewFlag`;
  - set check-out → `editRecord`;
  - remind → `remindRecords`;
  - unscheduled add/reject → `resolveAlert`;
  - leave approve → `useLeave.decide` → `remote.decide` (`store/leave.ts:49-51`);
  - uncovered notify → `notifyAlertManagers`.

  `markHandled` only hides an item for this session.
- **Health:** `GET /health/ready` on the API root, not under `/api/v1` (`modules/health/router.py`). It returns 200 `{status:"ok"}`, or 503 `degraded` with DB/Redis checks.
- **Admin routes:** `src/proxy.ts` sends signed-out visitors to sign-in only for the dashboard routes in its matcher, so new top-level routes are public by default.
- **Mobile:** `mobile/src/features/profile/settings-screen.tsx:205` already has a "Privacy & location use" row with inline text. The API URL comes from `EXPO_PUBLIC_API_URL` (`mobile/src/data/http/client.ts:11`).

## Approach
One branch, `feat/legal-status-and-1b`, off `integration/all-branches`, in a worktree. Built with subagents.

### Task 1: Site-staff and site-manager guard (backend + admin)
The explorer found the same wipe on two lists. `set_employees` and `set_managers` (`sites/service.py:62-111`) both **replace** the full list. The admin sends `[]` whenever its store couldn't load the people.
- **Backend:**
  - `PUT /sites/{id}/employees` (`sites/router.py:131-136`) also requires `EMPLOYEES_VIEW`.
  - `PUT /sites/{id}/managers` (`:120-121`) also requires `USERS_MANAGE`, because it changes users' site-manager role. *(My call.)*
  - `set_employees` only removes links for employees inside the caller's scope (reuse `EmployeeRepository.scope`, `employees/service.py:35-43`), so a branch-scoped manager can't remove staff they can't see.
  - Pytests:
    - a custom role with `sites.manage` and no `employees.view` gets 403, and the links are unchanged;
    - the same for managers without `users.manage`;
    - a scoped caller's PUT keeps links that are out of its scope.
- **Admin `features/sites/site-editor.tsx`:**
  - Hide the staff section and don't send `setSiteMembers` without `employees.view`.
  - Hide the managers picker and don't send `managerIds` unless `canLoadUsers(perms)` holds (`lib/permissions.ts:25`).
  - Map staff by employee **id** rather than display name (`:193`), so two people with the same name don't collide.
- Tick the checklist 1c item.

### Task 2: Close the three 1b items (gaps from the explorer)
- **Resend invitation:** real end to end, so no code change. Tick it. Add a 1c note: `POST /employees/{id}/invite` re-sends to employees who are already active (the backend has no state check).
- **Leave attachments** (`leave-drawer.tsx`):
  - Show an error line when `loadLeaveAttachments` fails, instead of swallowing it (`.catch(() => undefined)`).
  - Re-fetch the presigned links every 4 minutes while the drawer is open, because they expire after 300 s.
  - Tick it.
  - Add to the Step 0 checklist: set `PUBLIC_API_URL` in prod (local-storage file links use it).
- **Attention panel** (`attention-panel.tsx`):
  - Fix the permission gates:
    - Remind needs `perms.edit`;
    - Notify needs `perms.review`;
    - Unscheduled add/reject needs `perms.review` (`alerts.resolve`, which is what the server checks).
  - Make the messages honest:
    - `remindRecords` returning 0 → "No one to remind" (not "sent");
    - Notify with `sent === 0` → "No managers on this site to notify";
    - Unscheduled "Add to schedule" → reword to "Accept check-in", since the server approves the alert and creates no shift. *(My call: building shift creation is out of scope.)*
  - Leave approve stays optimistic (errors already surface through `useSyncError`).
  - Tick it.

### Task 3: Public legal and status pages (admin)
- **New route group `src/app/(public)/`:**
  - `terms/page.tsx` and `privacy/page.tsx` render long-form text from next-intl (en and fr). The layout is a simple centred article that reuses the auth layout's brand header, with a language switcher if one exists in the auth screens.
  - `status/page.tsx` is a client page. It fetches `<API origin>/health/ready` (derived from `NEXT_PUBLIC_API_URL` by stripping `/api/v1`). It shows ok / problems / couldn't-reach, the check time and a "Check again" button. It needs no auth.
- **Content:**
  - **Terms:** service description; who may use it (employers and their staff); accounts and security; acceptable use; customer data belongs to the customer; plans, billing and trial; availability; termination; liability limits; governing law placeholder; changes; contact.
  - **Privacy:**
    - roles: the employer is the controller and StaffSync the processor for employee data, while StaffSync is the controller for account and billing data;
    - data collected, mapped to the real features: name, email, phone; check-in/out times; GPS position at check-in and geofence distance; selfie photos; device info; leave requests and attachments; chat messages; audit logs;
    - purposes and legal bases (GDPR art. 6);
    - retention, using the company `retention_days` setting, 30–3650 days;
    - sub-processors as placeholders (hosting, email/SMS, Stripe, Sentry);
    - international transfers;
    - security;
    - rights (access, rectification, erasure, portability, objection) and how to exercise them;
    - a Cameroon section (Law No. 2024/017 on personal data protection; verify the exact citation in the draft and mark it for lawyer review);
    - contact placeholder, cookies (essential only), and changes.
- **Links:** replace `href="#"` in:
  - `app/(auth)/sign-in/page.tsx:40-42` (Privacy, Terms, Status);
  - `features/auth/invite-screen.tsx:218` (Terms, plus a Privacy link next to it);
  - `features/onboarding/steps/account-step.tsx:116` (Terms, Privacy).

  Use `next/link`, open in the same tab on footer links and in a new tab inside forms (so a half-filled sign-up isn't lost).
- **Proxy:** confirm `/terms`, `/privacy` and `/status` stay out of the sign-in redirect.

### Task 4: Mobile links
- Add an `EXPO_PUBLIC_WEB_URL` (dashboard origin) to the mobile env and example. Under the existing privacy row in `settings-screen.tsx`, add "Terms of service" and "Privacy policy" rows that open `${WEB_URL}/terms` and `/privacy` with `expo-web-browser` (or `Linking`, if that's what the app already uses). Strings go in en and fr.
- Add the same two links to the mobile sign-in screen footer if it has one.

### Task 5: Docs
- PRODUCTION-CHECKLIST.md:
  - tick the Step 0 Terms/Privacy/Status item, rewritten as "pages built (draft); lawyer review and fill the [placeholders]";
  - add a Step 0 item: "Have a lawyer review /terms and /privacy and fill in the operator details";
  - add a Step 4 note: "store privacy URL = <dashboard>/privacy";
  - tick 1c and the three 1b items.
- INTEGRATION-STATUS.md: add an entry.

## Not in scope
Cookie banner (essential cookies only); a status history or uptime chart; serving the legal text from a CMS.

## Verification
- `make admin` (typecheck, lint, i18n, build) and `make mobile` (typecheck, lint, jest).
- The backend test from Task 1, via `make backend-test-isolated PYTEST_ARGS=...`.
- `curl localhost:3000/terms`, `/privacy` and `/status` while signed out: 200 with no redirect.
- Browser (if Chrome is connected):
  - footer links on sign-in, invite and sign-up open the pages;
  - /status shows ok, then "Having problems" or "couldn't reach" with the API stopped;
  - as a custom role without `employees.view`, editing a site shows no staff section and leaves the staff untouched after a save.
- `grep -rn 'href="#"' admin/src` leaves only the in-app action links (forgot password, etc.), not legal or status links.
