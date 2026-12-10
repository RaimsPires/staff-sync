# 01 Architecture and flows

## Layout
- backend: FastAPI + SQLModel/asyncpg + Postgres(PostGIS) + Redis, alembic (backend/src/staffsync/migrations/versions: 6 revisions, single head 0005), arq worker (Dockerfile comment; workers/tasks.py), slowapi rate limits (core/limits.py).
- admin: Next.js (React Query, axios, next-intl, jspdf), scripts `typecheck`, `lint`, `i18n:check` (admin/package.json).
- mobile: Expo SDK 58, RN 0.88, expo-router, react-query, zustand persist, jest-expo (mobile/package.json). `ios/` folder committed.

## Backend endpoints
232 route decorators across 24 modules (`grep @router` backend/src/staffsync/modules). Modules: alerts, attendance, audit, auth, billing, branches, chat, companies, corrections, dashboard, devices, employees, files, health, leave, manager, notifications, realtime, reports, schedules, settings, sites, uploads, users_roles, webhooks. Authorization is via `RequestContext` (core/context.py) with `require_employee()` and permission checks; a complete per-endpoint role table should be generated from the OpenAPI schema in Phase 2 (docs disabled in prod: main.py:54). Attendance example (modules/attendance/router.py): employee `/attendance/check-in|check-out|sync` (59-69), `/me/attendance*` (75-107), proxy check (110-121), admin list/export/CRUD (129-239).

## Auth
- Password: Argon2id (core/security.py:18-30), constant-time-ish for unknown accounts.
- Access JWT EdDSA, 15 min, jti+sid required (core/security.py:99-107, core/config.py:22). Dev derives key from jwt_secret (security.py:79); prod expected to set `jwt_private_key_pem` (config.py:18).
- Refresh: rotation with family revoke (modules/auth/tokens.py via auth/router.py:40); mobile 30 d, web 7 d (config.py:23-24); web refresh in httponly cookie scoped to /auth with CSRF cookie (router.py:64-65).
- Rate limits 10/hour to 30/min on auth routes (auth/router.py:69-128), keyed by client IP (limits.py:7), taken from X-Forwarded-For only when sent by a trusted proxy (FORWARDED_ALLOW_IPS, backend/Dockerfile); plus a per-account lockout after 5 failures (auth/service.py:44-45).
- Mobile token storage: SecureStore, WHEN_UNLOCKED_THIS_DEVICE_ONLY (mobile/src/core/security/secure-storage.ts:7-8).
- Tenant isolation: repository filters `company_id` (common/repository.py:24); 57 module files reference company_id. Per-endpoint verification requires the DB-backed tests (test_security_matrix.py exists, not run).

## Check-in/out
modules/attendance/service.py `_verify` (132-149) + rules.py/verifiers.py: geofence distance and accuracy, mock-location flag, QR, selfie key must be under `selfies/{company}/{user}/` prefix (139,144), device binding hash, attestation status, time tolerance and max sync delay, max speed between points. Idempotency by `client_event_id` (185) plus HTTP IdempotencyMiddleware (core/idempotency.py). Offline events synced sorted by `captured_at`, trusted time only within tolerance (149, 265). Verdicts are flags (pending review) rather than hard blocks except as configured.

## Mobile specifics
Expo SDK 58, expo-router, `reactCompiler` and `typedRoutes` experiments (app.json). Modules: location, camera, secure-store, notifications, calendar, image-picker, device, dev-client, netinfo, crypto. No expo-task-manager (no background location). Requires development build (expo-dev-client, native modules, `ios/` present); `USE_MOCK` env switch (mobile/src/data/http/client.ts:12). iOS bundle id app.staffsync.mobile, appleTeamId set. No `eas.json`, no runtimeVersion, no updates config, no iOS privacy manifest/usage-description review beyond plugin strings. Android blocks storage/audio perms (good). EXPO_PUBLIC vars: API_URL, USE_MOCK only (no secrets).

## Config, secrets, ops
Config in core/config.py with env file; `.env` files gitignored and never committed (checked git history by filename). Dockerfile: python 3.13-slim, uv, runs as root, default CMD single uvicorn (backend/Dockerfile:13-15); compose is dev only (postgis 16, redis 7). Logging: core/logging.py, X-Request-Id (main.py:77-83). Health: modules/health/router.py (`/ready`). Security headers: nosniff, no-referrer, frame-ancestors, HSTS in prod (main.py:84-88). CORS default localhost only (config.py:28). Background jobs (workers/tasks.py): outbox relay, webhooks, absence detection, missing checkouts, shift extension, retention, selfie purge, anonymise deleted employees, push, billing grace, scheduled reports. Third parties: SMTP, Twilio/Africa's Talking, Expo push, Cloudflare R2, Stripe, Google/Microsoft SSO, Play Integrity, Sentry.

## Screen to endpoint
Mobile: http layer (mobile/src/data/http) used by features; `USE_MOCK` still branches in chat/manager (data/chat.ts:38,42; features/manager/queries.ts:29). Admin: `services/*.ts` call the API; `admin/src/data/*` demo modules still imported (e.g. DEMO_TODAY in features/attendance/*). Per INTEGRATION-STATUS.md:58-72 many admin screens remain partly demo.
