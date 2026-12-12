# Deploy runbook

How StaffSync goes to staging and production. Backend = one Docker image (`backend/Dockerfile`) run in three roles;
admin = a Next.js app; mobile = EAS builds. Example layout: `deploy/compose.prod.example.yml`.

## Pieces

| Piece | Runs as | Notes |
|---|---|---|
| Postgres 16 + PostGIS | managed service | two roles: owner (migrations) and `staffsync_app` (the API, row-level security) |
| Redis 7 | managed service | rate limits, sessions, arq queue |
| `migrate` | image with `ROLE=migrate` | `alembic upgrade head`, then exits. Once per release |
| `api` | image with `ROLE=api` (default) | uvicorn on :8000, behind an HTTPS reverse proxy. Healthcheck `/api/v1/health/live` |
| `worker` | image with `ROLE=worker` | arq jobs and crons (outbox, webhooks, pushes, absences, reports, retention, billing grace). One replica. Healthcheck `arq --check` |
| admin | Next.js (`yarn build && yarn start`, or Vercel) | same site as the API |
| mobile | EAS Build / Submit | `mobile/eas.json` |
| R2 | Cloudflare bucket | uploads go browser/phone → R2 via signed URLs |
| SMTP | any provider | codes, invitations, resets |
| Sentry | sentry.io or GlitchTip | one project (DSN) per app |

## One VPS with Docker, plus R2

The backend runs from `deploy/compose.prod.example.yml` on the VPS; files go to R2 (see below), never to the VPS disk.

1. Install Docker Engine with the Compose plugin. Open only 22, 80 and 443 in the firewall.
2. Postgres 16 with PostGIS, and Redis 7. The compose file has **no** database or Redis service: use managed ones, or
   add your own containers (no published ports, a persistent volume) and then backups are entirely yours.
3. **Before the first migration**, create the restricted app role, connected as the owner, with a password of your own
   (not the one in `backend/docker/01-app-role.sql`, which is for development): `CREATE ROLE staffsync_app LOGIN PASSWORD '...' NOSUPERUSER NOBYPASSRLS;`
   then `GRANT CONNECT ON DATABASE <db> TO staffsync_app;`. The migrations grant table rights only if the role exists.
4. Clone the repository on the VPS, put `backend.env` next to the compose file (`deploy/`), `chmod 600` it. Start from
   `backend/.env.example` with `APP_ENV=prod`, then set the secrets (next section). Never commit it (`.gitignore` does not
   cover `deploy/backend.env`).
5. From `deploy/`: `build`, `run --rm migrate`, `up -d --wait api worker` (commands at the top of the compose file).
   Set `STAFFSYNC_VERSION` to the git SHA so a rollback has a tag to go back to.
6. Put a reverse proxy on the host in front of `127.0.0.1:8000` for HTTPS. With Caddy:
   `api.example.com { reverse_proxy 127.0.0.1:8000 }`. It must forward WebSockets (Caddy does by default). The
   compose default `FORWARDED_ALLOW_IPS=172.16.0.0/12` covers a proxy on the host reaching the published port;
   narrow it to your compose network's gateway once known.
7. Admin on the same VPS or elsewhere (same site as the API): in `admin/`, set the `NEXT_PUBLIC_*` variables, then
   `yarn install --frozen-lockfile && yarn build && yarn start`, under a process manager, behind the same proxy.
   Leave `NEXT_PUBLIC_BILLING_ENABLED` and `NEXT_PUBLIC_SSO_ENABLED` unset at launch (billing and SSO hidden).

## Secrets (generate at deploy time)

Run on the VPS and paste each result into `backend.env`. Put them **only** in the production environment (staging gets
its own set), never in git, `.env.example`, a chat or a ticket. Keep a copy in a password manager.

```bash
openssl rand -base64 48                      # JWT_SECRET
openssl rand -base64 48                      # SERVER_PEPPER (run again: a different value)
openssl rand -base64 32 | tr '+/' '-_'       # FIELD_ENCRYPTION_KEY (Fernet key)
openssl genpkey -algorithm ed25519 | awk '{printf "%s\\n", $0}'   # JWT_PRIVATE_KEY_PEM, as one line
```

Wrap the PEM line in double quotes (`JWT_PRIVATE_KEY_PEM="..."`): Compose turns `\n` back into line breaks. The last
command needs OpenSSL (not the macOS LibreSSL). Changing `SERVER_PEPPER` later breaks what was hashed with it (such as
device bindings), and losing `FIELD_ENCRYPTION_KEY` makes stored two-factor secrets unreadable.

## Mobile: first managed build (`eas init`)

The app is a managed (prebuild) project: `mobile/ios` and `mobile/android` are generated and git-ignored.

1. `npm install -g eas-cli`, then `eas login` with the Expo account that will own the app.
2. `cd mobile && eas init`. It creates the project and writes its id into `app.json`; commit that change (push tokens
   need it).
3. Create the variables for the `preview` and `production` environments (`eas env:create`): `EXPO_PUBLIC_API_URL`
   (ending in `/api/v1`), `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_USE_MOCK=0`, `EXPO_PUBLIC_SENTRY_DSN`. Add
   `"environment": "preview"` / `"production"` to the matching profile in `mobile/eas.json` so each build reads them.
4. Signing and push: `eas credentials` (Apple distribution certificate, provisioning profile and APNs key; Android
   keystore and FCM V1 service account). Android push also needs `google-services.json` referenced by
   `android.googleServicesFile` in `app.json`, which is not set yet.
5. `eas build --profile preview --platform all`, check it on real devices, then
   `eas build --profile production --platform all` and `eas submit --profile production`.

## Order of a release

1. **Back up** the database (see Backups). Keep the dump until the release is confirmed good.
2. **Build** the backend image, tagged with the git SHA: `docker build -t staffsync-backend:<sha> backend`.
3. **Migrate**: run the image once with `ROLE=migrate` and the release's env (`docker compose -f compose.prod.example.yml run --rm migrate`). It must exit 0 before going on.
4. **Roll out** `api` then `worker` on the new tag; wait for both healthchecks.
5. **Deploy admin** (build with the release's `NEXT_PUBLIC_*` values; they are baked in at build time).
6. **Smoke test**: `/api/v1/health/ready`, sign in to the dashboard, the public `/status` page, a check-in from a phone on staging.
7. **Mobile** only when the app changed: `eas build --profile production`, then `eas submit`. Raise `APP_VERSION_MIN` only after the new build is live in the stores.

Migrations must stay backward compatible with the previous release (add columns/tables first, remove in a later release), so the old API keeps working between steps 3 and 4.

## Rollback

- **Code only** (no migration in the release): redeploy the previous image tag for `api` and `worker`; redeploy the previous admin build.
- **With a migration**: prefer rolling forward with a fix. If you must go back: `ROLE=migrate` cannot downgrade by itself; run `alembic downgrade <previous revision>` from the old image (`docker run --rm --env-file backend.env staffsync-backend:<old> alembic downgrade <rev>`), then redeploy the old tags. A downgrade that drops data is not a rollback: restore the backup from step 1 instead (see Restore), accepting the loss of writes since.

## Staging

A copy of production with its own database, Redis, R2 bucket, SMTP sender (or a sandbox), Sentry environment and
domains (`staging-app.example.com` / `staging-api.example.com`). `APP_ENV=staging` turns on the same start-up guard as
prod. Every release goes to staging first, using the same steps; mobile uses the `preview` EAS profile pointed at
staging's API (`EXPO_PUBLIC_API_URL`).

## Domain, CORS and cookies

Put the dashboard and the API on **the same site**, e.g. `app.example.com` and `api.example.com`:

- `CORS_ORIGINS=["https://app.example.com"]` (the public `/status` page calls the API from the browser too).
- `PUBLIC_API_URL=https://api.example.com`, `DASHBOARD_URL=https://app.example.com`.
- `COOKIE_SAMESITE=strict` works on the same site; set `COOKIE_DOMAIN=.example.com` only if a cookie must be shared between sub-domains. Different sites need `lax`/`none` (weaker).
- Admin: `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1`.
- TLS ends at the reverse proxy; set `FORWARDED_ALLOW_IPS` to the proxy's address/CIDR so the client IP (rate limits, sessions, audit log) comes from `X-Forwarded-For` only when the proxy sent it. Never `*` unless the API is reachable only through the proxy.

## R2 (file storage)

Create a bucket and an API token with Object Read & Write on it. Set `R2_BUCKET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`; leave `R2_ENDPOINT_URL` empty (`R2_JURISDICTION=eu` if the bucket has that data location). Add a
CORS rule on the bucket allowing `PUT` and `GET` from the dashboard origin with the `Content-Type` header. The start-up
guard refuses the local SeaweedFS keys and a localhost endpoint in staging/prod.

## SMTP

`SMTP_HOST`, `SMTP_PORT=587`, `SMTP_STARTTLS=true` (or 465 with `SMTP_SSL=true`), `SMTP_USERNAME`, `SMTP_PASSWORD`,
`SMTP_FROM_EMAIL` on a domain with SPF/DKIM set up. The guard refuses `SMTP_HOST=localhost` in staging/prod.

## Sentry

One project per app; each is off while its DSN is empty.

| App | Variable | Where |
|---|---|---|
| API + worker | `SENTRY_DSN` | backend env (runtime) |
| admin | `NEXT_PUBLIC_SENTRY_DSN` | admin build env (baked into the bundle) |
| mobile | `EXPO_PUBLIC_SENTRY_DSN` | EAS env for the profile (`eas env:create`) |

Readable stack traces need source maps: admin uploads them when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` (and
`SENTRY_URL` for GlitchTip/self-hosted) are set at build time. Mobile release builds skip the upload because `eas.json`
sets `SENTRY_DISABLE_AUTO_UPLOAD=true`; to upload, add `SENTRY_AUTH_TOKEN`/`SENTRY_ORG`/`SENTRY_PROJECT` as EAS secrets
and remove that line. Adding `@sentry/react-native` changed native code: rebuild the dev client (`npx expo run:ios` or
`eas build --profile development`).

Locally: `make dev` starts GlitchTip on http://localhost:8001; `make sentry-bootstrap` prints the login and the three DSNs.
To see a browser error: put the admin DSN in `admin/.env.local`, restart `yarn dev`, run
`setTimeout(() => { throw new Error("test") })` in the browser console, then open the `admin` project in GlitchTip.

## Backups and restore

- `scripts/db-backup.sh [file]` → `pg_dump -Fc` (`make db-backup`). Point it at production with
  `DATABASE_URL=<owner URL>` (use the owner role: row-level security hides rows from the app role) or the `PG*` variables.
  It needs `pg_dump` ≥ the server's major version on the machine running it.
- `scripts/db-restore.sh <file> [--yes]` → `pg_restore --clean --if-exists` into `DATABASE_URL` (`make db-restore FILE=...`). Stop `api` and `worker` first. Safer: restore into a new database, check it, then switch `DATABASE_URL`.
- `make backup-restore-test` → dumps the local DB, restores into a scratch DB and compares every table's row count. Run the same drill against a staging copy of production regularly.
- Schedule: daily dumps (plus the provider's point-in-time recovery if offered), kept off-site (e.g. a separate R2 bucket) for 30 days, and one before every release.

## Environment variables (backend)

Full list with comments: `backend/.env.example`. Must be set for staging/prod (the start-up guard refuses to boot on the dev secrets, a localhost CORS origin, a non-https `PUBLIC_API_URL`, the local storage keys and localhost SMTP/R2):

| Variable | Value |
|---|---|
| `APP_ENV` | `staging` or `prod` |
| `DATABASE_URL` | `postgresql+asyncpg://staffsync_app:...@host/db` (app role) |
| `MIGRATION_DATABASE_URL` | same database, owner role (used by `ROLE=migrate`) |
| `REDIS_URL` | `redis://` or `rediss://` URL |
| `JWT_SECRET`, `SERVER_PEPPER` | random, ≥ 32 / ≥ 16 chars |
| `JWT_PRIVATE_KEY_PEM` | Ed25519 private key (PEM) |
| `FIELD_ENCRYPTION_KEY` | Fernet key |
| `CORS_ORIGINS`, `PUBLIC_API_URL`, `DASHBOARD_URL` | real https origins |

Usually also: `R2_*`, `SMTP_*`, `SENTRY_DSN`, `FORWARDED_ALLOW_IPS`, `COOKIE_SAMESITE`/`COOKIE_DOMAIN`,
`EXPO_PUSH_ENABLED=true`, `SMS_PROVIDER` + its keys, `GOOGLE_*`/`MICROSOFT_*` (SSO), `STRIPE_*`, `APP_VERSION_MIN`,
`PLAY_INTEGRITY_PACKAGE_NAME`/`GOOGLE_SERVICE_ACCOUNT_FILE`/`APPLE_APP_ID`, `WEB_CONCURRENCY` (image, default 4).

Admin: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SENTRY_DSN`. Mobile (EAS env): `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`,
`EXPO_PUBLIC_USE_MOCK=0`, `EXPO_PUBLIC_SENTRY_DSN`. Mobile builds need `eas init` first (adds the project id to `app.json`).
