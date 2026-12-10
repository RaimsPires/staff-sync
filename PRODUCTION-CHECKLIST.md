# Production checklist

What is left before StaffSync can go to production, and what is already done.
Ticked items are finished and committed on `integration/all-branches`; the commit is in brackets.
Details and evidence: `docs/production-readiness/` (audit) and `INTEGRATION-STATUS.md` (change log).

Last updated: 2026-12-10

## Needs you (Claude cannot do these)

- [ ] Fix GitHub billing so CI runs, then `gh run rerun 48424271738`
- [ ] Rotate `JWT_SECRET` and `SERVER_PEPPER` (the old values are in git history, commit 9784b93), then add the gitleaks fingerprint to `.gitleaksignore`
- [ ] Decide mobile managed (prebuild) vs bare, then run `eas init` (needed for builds **and** push notifications)
- [ ] Give the Sentry DSNs (backend, admin, mobile)
- [ ] Decide on `xlsx` in the admin: SheetJS tarball, switch to exceljs, or accept the risk
- [ ] Test on real devices (1 iOS, 1 Android) and in a browser: full sign-in, check-in, offline, push
- [ ] Set `FORWARDED_ALLOW_IPS` to the load balancer address when deploying

## P0: blockers before any production launch

- [x] Consolidate all branches into `integration/all-branches` (backup tags made)
- [x] Production-readiness audit written (`docs/production-readiness/`)
- [x] Backend tests green and reproducible: `make backend-test-isolated` (cfb35aa)
- [x] CI pipeline for backend, admin, mobile, secrets scan and audits (2cacbb2); Makefile mirrors it (c8d50dc)
- [x] Production config guard: app refuses to start with default secrets or unsafe settings (d4830a4)
- [x] Dependency vulnerabilities: Next upgraded (f4ced8d), admin (0472883), mobile (47a00a5), backend 0 known (cfb35aa); only `xlsx` left (needs you)
- [x] Secrets removed from `.env.example` (c8d50dc)
- [ ] Remove or hide admin demo data in production builds (first part done: c560510)
- [ ] `eas.json` with dev / preview / production profiles (after the managed vs bare decision)
- [ ] Sentry in backend, admin and mobile (after DSNs)
- [ ] Real-device and browser test pass (needs you)

## P1: before the first paying customer

- [x] Docker image hardened: multi-stage, non-root, healthcheck, workers (d5c1a04)
- [x] Deleted employees' photo and avatar files removed by the retention job (dc9a526)
- [x] Cross-company (IDOR) tests on all 99 id routes (ebfec5f, cf3da0b)
- [x] Rate limit sees the real client IP behind a proxy; login lockout confirmed server-side (d6abf6a)
- [x] Mobile offline queue encrypted and wiped on sign-out (3737854)
- [x] Push token registered on every launch and cleared on sign-out (67b5212); real builds still need `eas init`
- [x] Admin edits protected against overwriting each other (If-Match) and long lists fully paged (67db8d4)
- [ ] Admin: a failed background save reloads everything and drops other unsaved edits
- [ ] Backend: site-manager role is skipped for users who already have another role
- [ ] Check whether scheduled report emails are really sent (tracker says no, a test says yes)
- [ ] Production domain setup: CORS and login cookie need admin and API on the same site
- [ ] Employee CSV import, badge and PIN wired in the admin
- [ ] Justify or remove the mobile calendar permission
- [ ] iOS privacy manifest, Play data-safety answers, privacy policy, data-retention doc, store assets
- [ ] Staging environment, deploy and rollback runbook
- [ ] Database backups with a tested restore
- [ ] iOS App Attest, or a written risk acceptance

## P2: hardening and scale

- [ ] Load tests with thresholds
- [ ] Metrics, alerting and dashboards
- [ ] End-to-end tests in CI (Maestro for mobile, Playwright for admin)
- [ ] Security scans: DAST, MobSF, SAST
- [ ] Admin accessibility audit and browser matrix
- [ ] Runbooks, published OpenAPI, infrastructure as code
