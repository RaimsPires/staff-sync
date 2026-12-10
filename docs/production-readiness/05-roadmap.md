# 05 Roadmap
Effort: S <= 2 days, M <= 1 week, L > 1 week.

## P0 Blockers before any production launch
| # | What | Why | Effort | Deps | Acceptance |
|---|---|---|---|---|---|
| 1 | Get backend suite green in a reproducible way (CI Postgres) | cannot trust 232 endpoints otherwise | S | none | `pytest` passes in CI, coverage reported |
| 2 | CI pipeline for all three packages + audits + gitleaks | no safety net | M | 1 | PRs blocked on failing checks |
| 3 | Prod config guard (secrets, JWT private key, encryption key, CORS) | silent insecure prod | S | none | app refuses to start with defaults when APP_ENV=prod; test covers it |
| 4 | Run full flow on real devices + browser; fix what breaks | status doc says never run | L | 1 | UAT checklist passes on 1 iOS + 1 Android |
| 5 | Decide managed (prebuild) vs bare; create eas.json (dev/preview/production, autoIncrement, channels, runtimeVersion) | cannot ship builds | M | none | EAS preview build installs and signs in |
| 6 | Triage critical/high dependency vulns | 14 critical on yarn audit | M | none | zero critical/high in prod deps or documented waiver |
| 7 | Remove/gate admin demo data and USE_MOCK in release builds | wrong data shown to customers | M | none | no import of admin/src/data demo modules in prod bundle |
| 8 | Sentry for backend, admin, mobile | blind in production | S | none | test error appears in each project |

## P1 Before first paying customer
Selfie file deletion in retention job (S); iOS App Attest or documented risk acceptance (L); encrypt/purge offline queue (M); push token registration (S); privacy policy, consent, data retention docs, store assets, Play data-safety, iOS privacy manifest (M); authz matrix + IDOR tests from OpenAPI (M); Docker hardening (non-root, gunicorn workers, healthcheck, pinned images), staging env + deploy + rollback runbook (M/L); backups with tested restore (M); admin pagination, If-Match ETags, employee import (M); justify or drop calendar permissions (S); ~~proxy-aware rate limit and server-side account lockout (S)~~ done (lockout already existed).

## P2 Hardening and scale
Load tests with thresholds and tuning (pool, indexes, caching) (M); metrics + alerting dashboards (M); Maestro E2E and Playwright E2E in CI (L); DAST, MobSF, SAST (M); certificate pinning and jailbreak/root detection if threat model demands (M); static OpenAPI publishing, runbooks (S); IaC (L); admin a11y audit and browser matrix (M).

## P3 Nice to have
Background geofence reminders (needs Play declaration), OTA channel automation, admin i18n completeness checks in CI (script exists), design-system docs.

## Definition of Done for production
- [ ] All P0 and P1 items closed; CI green on main
- [ ] Backend, admin, mobile tests pass; coverage thresholds set
- [ ] 0 critical/high vulnerabilities; secrets scan clean
- [ ] Prod boots only with valid secrets; staging mirrors prod
- [ ] Sentry + alerts live; backup restore rehearsed; rollback rehearsed
- [ ] Load test thresholds met at expected peak x2
- [ ] Real-device UAT signed off; store listings, privacy policy ready
- [ ] Single alembic head; migrations tested up and down

## Go/no-go
NO-GO today. Re-evaluate after P0. Foundations are good; the gap is verification, delivery infrastructure and release plumbing, not missing core features.
