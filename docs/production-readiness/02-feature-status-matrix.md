# 02 Feature status matrix
Status: Verified (read in code), Partially, Not done, Contradicted. "Run" = exercised end to end: none are, per INTEGRATION-STATUS.md:21.

| Feature | Backend | Admin | Mobile | Status | Evidence |
|---|---|---|---|---|---|
| Login, refresh, logout, MFA | yes | MFA step exists | yes | Partially (not run) | auth/router.py:64,175; INTEGRATION-STATUS.md:57 |
| SSO Google/Microsoft | built, needs keys | buttons demo-only | n/a | Partially | INTEGRATION-STATUS.md:36,58 |
| Roles/permissions, users & roles | yes | demo/partial | n/a | Partially | INTEGRATION-STATUS.md:58,110 |
| Company/tenant, sign-up | yes | sign-up verified with curl only | n/a | Partially | INTEGRATION-STATUS.md:20,58 |
| Employees | yes | list capped at 200, CSV import, badge, PIN not wired | n/a | Partially | INTEGRATION-STATUS.md:61-62,68 |
| Sites/branches | yes | break minutes, holidays, admins not saved | n/a | Partially | INTEGRATION-STATUS.md:65 |
| Shifts/schedules | yes | on API, not browser-tested | yes | Partially | INTEGRATION-STATUS.md:16 |
| Check-in/out | yes, idempotent | live board | yes | Partially (never on device) | attendance/service.py:180,226 |
| Offline sync | yes (`/attendance/sync`) | n/a | queue in AsyncStorage | Partially (untested) | service.py:259; offline-queue.ts:94; INTEGRATION-STATUS.md:44 |
| Corrections/approvals | yes | partial | yes | Partially | modules/corrections |
| Reports/exports | yes, PDFs, scheduled | demo-only per doc | n/a | Partially | INTEGRATION-STATUS.md:36,58 |
| Notifications/push | yes (Expo) | menu | push token never registered | Partially | INTEGRATION-STATUS.md:48 |
| Audit log | yes | demo-only per doc | n/a | Partially | core/audit.py; INTEGRATION-STATUS.md:58 |
| Settings | yes | demo-only per doc | n/a | Partially | INTEGRATION-STATUS.md:58,119 |
| Billing/subscription | Stripe, needs keys | demo plans, limit hardcoded 20 | n/a | Partially | INTEGRATION-STATUS.md:36,68 |
| Onboarding | yes | wizard verified with curl | n/a | Partially | INTEGRATION-STATUS.md:20 |
| Leave | yes | on API | yes | Partially | INTEGRATION-STATUS.md:16 |
| Chat | yes | yes | yes | Partially (USE_MOCK branches) | mobile/src/data/chat.ts:38 |
| iOS App Attest | not built | n/a | n/a | Not done | attestation.py:7 |
| Employee erasure | endpoint documented not built (doc) but anonymise job exists | | | Partially/Contradicted | INTEGRATION-STATUS.md:39; tasks.py:189 |
| Force update (426) | yes | n/a | yes | Verified (code) | INTEGRATION-STATUS.md:49 |

## Doc claims
- "Full backend suite green" (INTEGRATION-STATUS.md:32): Unverified; could not run, DB rejected credentials.
- "Phase 5 cleanup: not started" (line 21) is consistent with remaining mock/demo data: Verified.
- Commit "mock data and unused codes removed" (e66f452) vs admin/src/data still present: Partially contradicted.

## TODO/FIXME
Zero TODO/FIXME/HACK markers in admin/mobile/backend sources. Debt is tracked in INTEGRATION-STATUS.md instead. Mock/demo references in 15+ admin files (data/*, attendance, alerts, live, dashboard).
