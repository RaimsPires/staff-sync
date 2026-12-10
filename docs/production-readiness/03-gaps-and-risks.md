# 03 Gaps and risks
Severity: B=Blocker, H=High, M=Medium, L=Low. Items marked (unverified) need DB-backed tests or runtime checks.

## Security
| Sev | Gap | Evidence | Fix |
|---|---|---|---|
| B | Insecure secret defaults, no prod startup guard | core/config.py:19,25 | Fail startup when app_env=prod and secrets/keys default or `jwt_private_key_pem`, `FIELD_ENCRYPTION_KEY` empty (encryption key otherwise derived from jwt_secret, security.py:154) |
| ~~H~~ Fixed | Rate limit keyed by IP; behind a proxy every client would share the proxy IP | core/limits.py:7, backend/Dockerfile | Phase 2: uvicorn runs with --proxy-headers and trusts X-Forwarded-For only from FORWARDED_ALLOW_IPS (default 127.0.0.1; set to the load balancer range in deploy). Verified: trusted proxy logs the real client IP, a spoofed header from elsewhere is ignored. Per-account lockout already existed server-side (auth/service.py:44-45, 140, 262-273: 5 failures lock 15 min; tested in tests/test_auth_org.py:18); the admin counter is only UX and also shows the server's ACCOUNT_LOCKED. |
| H | Vulnerable dependencies | yarn audit: mobile 13 critical/51 high; admin 1 critical/6 high | triage, upgrade, add audit to CI; run pip-audit |
| H | Spoofing: mock flag Android-only; iOS attestation missing; attestation never blocks | use-site-proximity.ts:73; attestation.py:7; config.py:93 | implement App Attest, make attestation policy-configurable per site, server-side plausibility (speed check exists) |
| ~~M~~ Fixed | Offline queue (location+event data) unencrypted in AsyncStorage | mobile/src/data/offline-queue.ts, mobile/src/core/security/encrypted-storage.ts | Phase 2: AES-256-GCM (expo-crypto) with a per-device key in Keychain/Keystore (WHEN_UNLOCKED_THIS_DEVICE_ONLY); old plain-text queues are read once and rewritten encrypted; undecryptable data is dropped. Wiped with its photos and key on sign-out; a queue left by another user is wiped at sign-in, never replayed under the new account; selfie/proxy photos deleted once the server answered. Not verified on a device yet (native AES only runs there). |
| M | CORS single localhost default; `allow_headers=*`; cookie SameSite=Strict needs same site | config.py:28,31; main.py:71 | explicit prod origins; document domain layout |
| M | No certificate pinning, no root/jailbreak detection | not found in mobile/src | decide per threat model; at least attestation |
| ~~M~~ | Tenant isolation: **verified in Phase 2.** tests/test_tenant_isolation.py has company B's admin call all 99 id routes with company A's real ids (all 23 tenant id kinds: employee, site, branch, schedule, shift, record, leave type/request/balance, alert, user, role, webhook + delivery, correction, holiday, conversation, message, saved report, export, import job, API key, notification): all 403/404, A's data unchanged; the test fails if a new id kind appears unseeded. Employee-to-colleague record access refused. Checked the test bites: a planted missing ownership check is reported by route; a planted missing company filter is still blocked by forced RLS (tests run as the non-owner app role), so isolation has two layers | tests/test_tenant_isolation.py | none |
| L | Docs disabled in prod (good) but docs path CSP check convoluted | main.py:86 | simplify |
| ok | No `.env` ever committed; no key-pattern hits in tree; Argon2id; EdDSA; refresh rotation; SecureStore for tokens | git ls-files; security.py | keep; add gitleaks to CI |

## Reliability
- ~~H: Selfie purge removes DB refs, not stored files~~ **Correction (Phase 2): Contradicted.** `purge_selfies` already deletes the stored file first (backend/src/staffsync/workers/tasks.py:165) and is tested (tests/test_providers.py:350); the status doc line was stale. The real gap was the retention anonymise job leaving the employee photo and avatar files in storage: fixed in Phase 2.
- ~~M: Admin last-write-wins, no If-Match~~ Fixed in Phase 2: the admin remembers the `version` it read (admin/src/lib/versions.ts) and sends If-Match on employee, site and attendance edits; a stale save gets 409 VERSION_CONFLICT, the screen reloads the latest data and shows the server's (translated) message. Today's live-board rows carry no version, so those edits are not checked. Backend test: test_stale_dashboard_edits_are_refused_not_silently_overwritten. Still open: a failed background save reloads everything (INTEGRATION-STATUS.md:71).
- M: Offline sync conflicts: events trusted by `captured_at` within tolerance only (service.py:149); device clock changes need tests.
- M: Backups/restore, migration rollback: nothing documented (single head OK). Release step `alembic upgrade head` only in a Dockerfile comment.
- M: Idempotency exists in two layers (positive); verify behaviour under concurrent double taps with a test (unique constraint on client_event_id: unverified).

## Performance
- M: Check-in does several queries per call (device, shift, last point; service.py:132-149); acceptable but untested at 8:00 spike. Plan load test.
- M: 70 index/index=True declarations: good start; EXPLAIN review needed. Admin employee list: already paged through every page (services/org.ts loadAllEmployees); Phase 2 fixed the remaining single-page reads: moving a retired branch's employees (only the first 200 were moved) and both alerts lists (first 200 only).
- M: Single uvicorn process in default CMD; gunicorn recommendation only in comment (Dockerfile:12-15). Pool size config unverified (core/db.py).

## Observability
- H: Sentry only backend and optional (main.py:37), none in admin/mobile. No metrics endpoint, no alert rules. Logging is basic (core/logging.py, 32 lines). Fix: Sentry on all three, Prometheus/OTel, uptime and error-rate alerts.

## DevOps
- B: No CI. B: no staging/prod environments or IaC. H: Dockerfile runs as root, no healthcheck, no multi-stage, `uv:latest` unpinned. M: no rollback plan, zero-downtime deploys undefined. Fix: GitHub Actions (backend lint/tests with postgis service, admin typecheck/lint/build, mobile tsc/lint/jest, audits, gitleaks), pinned base images, non-root user.

## Mobile release (Expo/EAS)
- B: no eas.json: profiles development/preview/production, `autoIncrement`, channels, `runtimeVersion` (appVersion policy recommended since native code is present), EAS Update rollback plan; credentials (Apple team id is set in app.json).
- B: Bare vs managed ambiguity: `mobile/ios/` committed. Decide: remove ios/android from git and use prebuild (CNG) so app.json plugins are the source of truth, or commit to bare. Currently app.json permissions may not reflect the native project.
- H: iOS privacy manifest and Info.plist usage strings review; plugin strings exist for location, camera, calendar, photos (app.json). Location is foreground only: no Play background-location declaration needed. Calendar permissions requested on Android (READ/WRITE_CALENDAR): justify or drop (store review).
- ~~H: Push token never registered~~ Partly fixed in Phase 2: it was only sent from the first-run setup screen, so any later sign-in or token rotation never reached the server. Now sent on every signed-in launch/reconnect and on OS token rotation (mobile/src/core/notifications/push.ts, app/(app)/_layout.tsx), and cleared server-side on sign-out (new DELETE /devices/me/push-token, so a signed-out employee's notifications stop reaching the phone). **Still blocked:** app.json has no EAS projectId, so Expo issues no push token in builds until `eas init` is run (needs the managed vs bare decision). Force-update exists. Crash reporting missing. Store listing assets and privacy policy not in repo.
- M: Dependency compatibility: run `npx expo-doctor` (could not run offline); 15 lint warnings.
- M: `expo-dev-client` is a dependency; Expo Go cannot be used with these native modules plus custom builds.

## Admin
- H: Demo data shipped (admin/src/data/*, DEMO_TODAY usage). M: no tests (0 admin test files), no a11y audit, role-based UI unverified, no pagination on employees. L: 1 lint warning (window.location.assign).

## Docs
- M: README accuracy unverified end to end; no runbooks; OpenAPI exists (FastAPI) but disabled in prod: publish a static spec artifact. Status doc is candid and useful.

## Privacy
Employee location and selfies are personal data. Needs: privacy policy, consent screen, DPA, retention periods documented (jobs exist: tasks.py:153-189), erasure endpoint, field encryption key managed separately from the JWT secret.
