# Shared environment for the e2e stack (sourced by api.sh and worker.sh). Everything points at a SEPARATE database
# (staffsync_e2e), a separate Redis db index and separate ports (API 8010, admin 3010), so a running `make dev` and its
# database are never touched. The backend runs from a scratch working directory, so backend/.env is never read:
# every value comes from here or from the defaults in core/config.py. All values are the fixed DEV-ONLY ones from
# backend/.env.example and docker-compose.yml.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
BACKEND="$ROOT/backend"
E2E_DB=staffsync_e2e
# Another project on 5433/6380: remap the containers (COMPOSE_FILE with an override) and set E2E_PG_PORT/E2E_REDIS_PORT.
E2E_REDIS_DB=7
E2E_WORKDIR="${TMPDIR:-/tmp}/staffsync-e2e"
mkdir -p "$E2E_WORKDIR"

# Send this script's output to $E2E_WORKDIR/<name>.log (Playwright stays quiet); on a setup failure, show its tail.
log_to() {
  local name=$1
  LOG="$E2E_WORKDIR/$name.log"; : >"$LOG"
  exec 3>&2 >>"$LOG" 2>&1
  # An EXIT trap, not ERR: bash 3.2 does not run an ERR trap when `set -e` stops inside a function or subshell (the
  # `backend` helper). The names are expanded now (double quotes): $1 is gone by then and `set -u` would abort on it.
  # A successful start never fires it: the scripts end in `exec`, which replaces the shell.
  trap "rc=\$?; if [ \$rc -ne 0 ]; then echo 'e2e stack: $name failed (exit '\$rc'), last lines of $LOG:' >&3; tail -40 '$LOG' >&3; fi" EXIT
}

export APP_ENV=dev
export DATABASE_URL="postgresql+asyncpg://staffsync_app:staffsync_app@localhost:${E2E_PG_PORT:-5433}/$E2E_DB"
export MIGRATION_DATABASE_URL="postgresql+asyncpg://staffsync:staffsync@localhost:${E2E_PG_PORT:-5433}/$E2E_DB"
export REDIS_URL="redis://localhost:${E2E_REDIS_PORT:-6380}/$E2E_REDIS_DB"
export CORS_ORIGINS='["http://localhost:3010"]'
export COOKIE_SAMESITE=strict
export PUBLIC_API_URL=http://localhost:8010
export DASHBOARD_URL=http://localhost:3010
export SENTRY_DSN=
export SMTP_HOST=localhost SMTP_PORT=1025 SMTP_STARTTLS=false SMTP_SSL=false
export SMTP_FROM_EMAIL=no-reply@staffsync.app
export SMS_PROVIDER=console EXPO_PUSH_ENABLED=false
export R2_BUCKET=staffsync R2_ENDPOINT_URL=http://localhost:8333
export R2_ACCESS_KEY_ID=staffsync-dev R2_SECRET_ACCESS_KEY=staffsync-dev-secret
export LOCAL_STORAGE_DIR="$E2E_WORKDIR/storage"

backend() { (cd "$E2E_WORKDIR" && uv run --project "$BACKEND" "$@"); }
