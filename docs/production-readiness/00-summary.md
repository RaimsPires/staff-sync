> **Superseded (2026-12-25):** this is the 9 December audit. Current state: [docs/ROADMAP.md](../ROADMAP.md).

# StaffSync production readiness: summary (2026-12-09, branch integration/all-branches)

## Verdict: NO-GO
The backend is substantial and thoughtfully built (Argon2id, EdDSA JWT with refresh rotation, idempotent check-in, geofence/mock/attestation flags, outbox, retention jobs). But nothing has been run end to end on a device or in a browser (INTEGRATION-STATUS.md:21), there is no CI, no EAS config, no Sentry on admin/mobile, the backend suite could not run in my environment, and the admin still ships demo data. Estimated 6 to 10 weeks of focused work to a defensible first paid launch.

## Top 10 risks
1. **Never run on a real device/browser** (INTEGRATION-STATUS.md:21). Blocker.
2. **No CI/CD at all** (no `.github/`, no pipeline). Blocker.
3. **No EAS setup**: no `eas.json`, no profiles/channels/runtimeVersion/OTA; `mobile/ios/` is committed (bare/prebuilt) so config plugins in app.json may not apply. Blocker.
4. **Dev defaults not refused in prod**: `jwt_secret`/`server_pepper` have insecure defaults and `is_prod` only toggles docs/HSTS (backend/src/staffsync/core/config.py:19,25,98; main.py:54,87). A misconfigured prod boots silently. Blocker.
5. **Admin still partly demo data**: `admin/src/data/*` (537 lines) and `DEMO_TODAY` used in attendance screens (e.g. admin/src/features/attendance/model.ts:1); status doc lists many "demo-only" screens (INTEGRATION-STATUS.md:58). High.
6. **iOS App Attest unverified; Play Integrity needs keys; attestation only adds flags** (core/config.py:93; attestation.py:7). Mock-location flag is Android-only (mobile/src/core/location/use-site-proximity.ts:73). Location/time spoofing on iOS is weakly defended. High.
7. **Dependency vulnerabilities**: yarn audit mobile 203 (13 critical, 51 high), admin 23 (1 critical, 6 high); pip-audit not installed so backend unscanned. High.
8. **Offline queue and tokens on device untested; offline queue in AsyncStorage (unencrypted) holds location events** (mobile/src/data/offline-queue.ts:1,94). Tokens do use SecureStore (core/security/secure-storage.ts). Medium/High.
9. **Observability gap**: backend Sentry optional (main.py:37), none in admin/mobile; no metrics, no alerting. High.
10. **Privacy/compliance of employee location**: retention jobs exist (workers/tasks.py:153,165) and delete selfie files (an earlier version of this report wrongly said otherwise; corrected in Phase 2); no privacy policy/store assets found; no background location so Play declaration not needed (good). High.

## Readiness score (0 to 10)
| Area | Score | Note |
|---|---|---|
| Backend functionality | 7 | 232 route decorators, 24 modules, 1 alembic head |
| Backend security | 6 | strong primitives; prod config guard and tenant tests unverified here |
| Backend tests | 6 | Phase 2: full suite runs green against a clean Postgres+Redis (150 tests). No coverage config yet |
| Admin | 4 | typecheck/lint pass; demo data, no tests, no pagination |
| Mobile | 5 | tsc pass, 79 jest tests pass, 0 lint errors; never on device |
| Mobile release (EAS) | 1 | no eas.json |
| DevOps | 2 | Dockerfile (runs as root, uvicorn single process), no CI/IaC |
| Observability | 3 | request IDs, /health/ready, optional Sentry |
| Docs | 4 | status doc candid, README not verified end to end |

## What I could not verify
Backend pytest (Postgres at the configured URL rejected the password; I did not touch DB config), coverage numbers, `expo-doctor` (not installed, would need download), pip-audit, DAST, git-history secret scan beyond file-name check (no `.env` ever committed; no key-pattern hits in working tree).
