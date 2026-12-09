# 04 Test audit and strategy

## Current state (measured)
| Package | Tests | Result | Coverage |
|---|---|---|---|
| backend | 13 files in backend/tests (attendance_flow, auth_org, business_flows, chat, credentials, i18n, idempotency, mailing, providers, reminders, security_matrix, units) | **Could not run**: asyncpg `InvalidPasswordError` for user "staffsync" against the configured DB. Ruff: all checks passed | not measurable; no pytest-cov configured |
| mobile | 13 suites | 79/79 passed | not collected (add `--coverage`) |
| admin | 0 test files, no test script | n/a | 0% |
| E2E / load / security | none | | |

## Plan by layer
Common: add `.github/workflows/ci.yml` with jobs per package; fail on coverage regression.

1. **Backend unit + API** (pytest, pytest-asyncio, httpx AsyncClient, Postgres+PostGIS service container, factory-boy or existing tests/helpers.py). Layout `backend/tests/{unit,api,authz,migrations}`. Cases: check-in inside/outside geofence, low accuracy, mock flag, future `captured_at`, expired sync delay, double tap with same `client_event_id` returns same record, concurrent double tap (asyncio.gather), proxy check without PIN, cross-day shift. **Authz matrix**: parametrize over every route from `app.openapi()` x {anon, employee, site_manager, branch_admin, company_admin, other-tenant admin}; assert expected 401/403/404 and that tenant B can never read tenant A ids (IDOR). Extend tests/test_security_matrix.py.
2. **Contract**: export OpenAPI in CI; `schemathesis` against test app; generate TS types for admin/mobile from the schema (openapi-typescript) and fail CI on drift; mobile mappers already tested (mobile/src/data/http/__tests__).
3. **Admin**: Vitest + React Testing Library for model/hooks; Playwright E2E (login, MFA, create site, employee, view attendance, export, role-restricted nav) against docker-compose stack with seed. Folder `admin/tests/{unit,e2e}`.
4. **Mobile unit/component**: keep jest-expo; add RNTL; mocks for expo-location, camera, secure-store, notifications in `mobile/jest.setup.ts`; cases: token refresh on 401, queue replay ordering, 426 screen, permission denied states.
5. **Mobile E2E**: Maestro flows in `mobile/e2e/*.yaml` run on EAS development/preview builds: login, check-in, check-out, offline check-in then sync, permission denied, expired token, mock location blocked.
6. **Load** (k6, `loadtests/`): morning spike (ramp to N,000 check-ins in 5 min), admin dashboard sustained, spike, 4h soak. Thresholds: p95 < 500 ms check-in, p99 < 1.5 s, error rate < 0.5%, no connection-pool exhaustion, DB CPU < 70%. Observe pool waits, locks, outbox lag.
7. **Security**: Bandit + Semgrep, pip-audit, yarn audit (currently 203 mobile / 23 admin findings), gitleaks (CI + history), ZAP baseline on staging, JWT tampering (alg none, wrong kid, expired, reused refresh), rate-limit tests, MobSF on the EAS APK/IPA, grep of release JS bundle for secrets.
8. **Data/migrations**: alembic upgrade head from empty and downgrade -1 in CI, single-head check (`alembic heads | wc -l == 1`), seed script, backup/restore drill on staging.
9. **Resilience**: toxiproxy for latency/loss, backend down during check-in (queue then sync), device clock +/- 1 day, GPS spoofing apps on Android, airplane mode.
10. **UAT on real devices** (TestFlight/Play internal): poor signal, old low-RAM Android, battery saver, first-launch permission flows, French locale, offline for an hour then sync, two phones same account.
