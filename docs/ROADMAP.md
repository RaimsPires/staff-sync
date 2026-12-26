# StaffSync: what is left and what to improve

Written 2026-12-25 from branch `fix/e2e-bugs-launch-prep`.
This is the overview. The tick list stays [PRODUCTION-CHECKLIST.md](../PRODUCTION-CHECKLIST.md).

Effort: **S** up to 2 days, **M** up to 1 week, **L** more than 1 week. These are rough estimates for one developer.

## 1. Current level

The main features for a first launch are built: backend, admin dashboard and mobile app are connected to each other. The app is **not deployed and not tried on real phones**, and a few settings do nothing (section 2). It is not ready for paying customers yet.

| Part | Source lines (py/ts/tsx) | Checks run on 2026-12-25 |
| --- | --- | --- |
| Backend (FastAPI) | about 13,700 | 219 tests passed, ruff clean |
| Admin (Next.js) | about 25,700 | typecheck, lint (1 warning), i18n, 29 tests, production build: all passed |
| Mobile (Expo) | about 17,500 | typecheck passed, lint (13 warnings), 127 tests passed in two reruns |

- **Flaky mobile tests (fixed 2026-12-26):** on a cold cache the first test of some files took 7–10 s to compile React Native components, over the 5 s limit. The limit is now 30 s.
- **End to end:** not rerun here. The checklist records a green run on 2026-12-12 (12 Maestro flows, 34 Playwright tests).
- **Not covered:** real devices, real providers (e-mail, SMS, push, R2, Stripe, SSO), load, coverage measurement.
- **Git:** `fix/e2e-bugs-launch-prep` was merged into `main` and pushed on 2026-12-26.

## 2. Defects and gaps found in this analysis

None of these were in the checklist, except where noted. They were found by reading the code.

### Fix before launch

| # | Problem | Where | Suggested fix | Effort |
| --- | --- | --- | --- | --- |
| 1 | ~~Auto check-out never happens.~~ **Fixed** on `fix/auto-checkout`: the worker records the scheduled shift end and raises an alert for a manager. Not yet seen in a browser. | [auto_checkout.py](../backend/src/staffsync/modules/attendance/auto_checkout.py) | None | done |
| 2 | ~~"Block mock location" does nothing.~~ **Fixed**: when on, the server refuses spoofed check-ins and check-outs, including offline and proxy ones. Not yet tried on a phone. | [service.py](../backend/src/staffsync/modules/attendance/service.py) | None | done |
| 3 | ~~"Allow offline" is not enforced.~~ **Fixed**: the app refuses to queue at such a site and the server flags an offline event that still arrives. Offline check-in itself also no longer ends on "location failed". Not tried on a phone. | [verifiers.py](../backend/src/staffsync/modules/attendance/verifiers.py) | None | done |
| 4 | ~~Notification settings are ignored.~~ **Fixed**: chosen roles and in-app, push and e-mail channels are used. SMS column hidden. Real e-mail and push delivery not tried. | [routing.py](../backend/src/staffsync/modules/notifications/routing.py) | None | done |

### Fix soon

| # | Problem | Suggested fix | Effort |
| --- | --- | --- | --- |
| 5 | The admin has no error page or not-found page of its own. The mobile app has no custom crash screen. | Add `error.tsx`, `not-found.tsx` and a mobile error boundary | S |
| 6 | Request rate limits cover sign-in routes only ([auth/router.py](../backend/src/staffsync/modules/auth/router.py)). | Add a default limit per user | S |
| 7 | ~~Slow mobile tests time out on a cold cache.~~ **Fixed**: the test timeout is 30 s. | None | done |
| 8 | The [README](../README.md) points to `Backend API.md`, `Admin Dashboard.md` and `Mobile App.md`, deleted in commit `e66f452`. | Restore them from git, or remove the references | S |

## 3. Left to build before launch

### Needs the owner (accounts, decisions, hardware)

- [ ] Fix GitHub billing so CI runs
- [x] Merge the current branch into `main` and push (2026-12-26)
- [ ] Rotate `JWT_SECRET` and `SERVER_PEPPER` (old values are in git history)
- [ ] Production domain, with admin and API on the same site
- [ ] Deploy API, worker and admin; set `FORWARDED_ALLOW_IPS`, `CORS_ORIGINS`, `PUBLIC_API_URL`
- [ ] File storage (R2 or S3)
- [ ] Real e-mail, SMS and push accounts
- [ ] Staging environment, and scheduled off-site database backups
- [ ] Sentry addresses (DSNs) for the three apps
- [ ] `eas init` (needed for builds and push notifications)
- [ ] Lawyer review of the Terms and Privacy pages, and fill in the placeholders
- [ ] Run the site-manager gap report on production data
- [ ] Test on one iPhone and one Android phone: offline queue, selfie, push, QR scan

Steps are in the [deploy runbook](deploy-runbook.md).

### Can be coded now

Done on 2026-12-26 (`feat/roadmap-codable`):

- [x] Defects 3 and 4
- [x] New leave: preview warnings show against the real API
- [x] Editing a "changes requested" leave is no longer blocked by its own days
- [x] No "0 days left" on the unpaid leave card
- [x] A failed leave submit shows a message on the review step
- [x] Proxy check-in with no GPS fix says so (it claimed "outside the site")
- [x] Verified: `UNSCHEDULED` on mobile, flag review with a real flagged record, live board reconnect and pause, deactivated sites in the site list. Faults found on the way are fixed: walk-ins were missing from today's board, unscheduled flags could not be approved from the record, resume lost updates
- [x] Terms and Privacy speak of billing and Stripe only when billing is on (there is no billing help page)

Still open, found during that work:

- [ ] "Add manual record" only offers people who have a shift or a check-in today, so nobody can be picked on a day off
- [ ] Admin e2e: three attendance tests fail when run after 17:00 Africa/Douala, because the seed publishes no shift for the current day
- [ ] Push notification titles are sent in English whatever the person's language (e-mails are translated)

## 4. App store requirements

- [ ] A way for the store reviewer to test. They are not at a work site, so they need a demo account and a site they can check in to (new finding).
- [ ] Justify or remove the calendar permission
- [ ] iOS privacy manifest, Play data-safety answers, data retention document, store images
- [ ] Privacy policy address in the store listing
- [ ] iOS App Attest, or a written acceptance of the risk
- [ ] Recommended before the first store build: over-the-air updates (`expo-updates` is not installed), so JavaScript fixes do not need a store release (new finding)

## 5. Upgrades after launch

Ordered by likely customer value. This order is a judgement, not from user research.

| Priority | Area | What to add | Effort |
| --- | --- | --- | --- |
| 1 | Payroll | Overtime rules, payroll export | L |
| 1 | Leave | Accrual and carry-over, per-employee policies, live updates, holiday calendar screen | L |
| 1 | Attendance | History older than 31 days, export of the full range | M |
| 2 | Planner | Overnight shifts, unassign a shift, employee groups, identify people by id instead of name, live updates | L |
| 2 | Employees | Badge and PIN in the admin, documents (contracts, IDs), profile photo, call/message/e-mail links | M to L |
| 2 | Managers | Combined "all my sites" view, branch admins | M |
| 3 | ~~"Allow offline" is not enforced.~~ **Fixed**: the app refuses to queue at such a site and the server flags an offline event that still arrives. Offline check-in itself also no longer ends on "location failed". Not tried on a phone. | [verifiers.py](../backend/src/staffsync/modules/attendance/verifiers.py) | None | done |
| 3 | ~~"Allow offline" is not enforced.~~ **Fixed**: the app refuses to queue at such a site and the server flags an offline event that still arrives. Offline check-in itself also no longer ends on "location failed". Not tried on a phone. | [verifiers.py](../backend/src/staffsync/modules/attendance/verifiers.py) | None | done |
| 3 | ~~"Allow offline" is not enforced.~~ **Fixed**: the app refuses to queue at such a site and the server flags an offline event that still arrives. Offline check-in itself also no longer ends on "location failed". Not tried on a phone. | [verifiers.py](../backend/src/staffsync/modules/attendance/verifiers.py) | None | done |

The full list is in step 5 of the [checklist](../PRODUCTION-CHECKLIST.md).

## 6. Technical improvements

| Topic | Today | Improvement | Effort |
| --- | --- | --- | --- |
| Admin data loading | All employees and organisation data load at sign-in; leave inbox stops at 200 requests | Page and search on the server | L |
| Worker jobs | One transaction per job; one query per row when detecting absences and missing check-outs; nightly shift extension handles all companies at once | Batch per company, so one bad row cannot block everyone | M |
| Database connections | Up to 20 per process ([db.py](../backend/src/staffsync/core/db.py)), 4 API processes plus the worker | Check against the managed Postgres limit | S |
| Monitoring | Health check, logs, optional Sentry | Metrics, alerts, dashboards | M |
| Testing | No coverage number; end-to-end tests are not in CI | Measure coverage; run Playwright and Maestro in CI | M |
| Load | Never tested | Test the morning check-in peak | M |
| Security | No automated scans beyond secrets and dependencies | SAST, DAST, MobSF | M |
| Accessibility | Not audited | Audit the admin, check a browser list | M |
| Large files | `record-drawer.tsx`, `auth/service.py`, `proxy-screen.tsx` are over 500 lines | Split when next changed | S each |
| Address search | Public OpenStreetMap service, rate limited | Paid geocoder or a proxy | S |

## 7. Out-of-date documents

- [docs/production-readiness/](production-readiness/00-summary.md): the 9 December audit. Most of its blockers are fixed (CI file, config guard, `eas.json`, admin demo data).
- [admin/docs/KNOWN-LIMITATIONS.md](../admin/docs/KNOWN-LIMITATIONS.md): says there is no button to erase a person, but the admin now has one.
- [INTEGRATION-STATUS.md](../INTEGRATION-STATUS.md): long history where old and current items are mixed.

## 8. Suggested order

1. Fix GitHub billing (the branch is merged and pushed). **S**
2. Fix defects 3 and 4 (hide what cannot be finished). **S to M**
3. Fix the leave defects and add the error pages. **M**
4. Set up staging and production, `eas init`, Sentry, backups. **M**
5. Test on real phones and fix what breaks. **M to L**
6. Legal text and store material, then submit. **M**
7. Launch, then payroll, leave rules and longer attendance history. **L**
