#!/usr/bin/env bash
# Playwright webServer #3: the admin, built into its own directory (.next-e2e) against the e2e API, served on :3010.
# NEXT_PUBLIC_* values are fixed at build time and override admin/.env.local; Sentry stays off unless the caller sets
# NEXT_PUBLIC_SENTRY_DSN (the Sentry spec does, with its own config).
set -euo pipefail
source "$(dirname "$0")/env.sh"
PORT=${E2E_ADMIN_PORT:-3010}
log_to "admin-$PORT"
cd "$ROOT/admin"
export NEXT_DIST_DIR=${NEXT_DIST_DIR:-.next-e2e}
export NEXT_PUBLIC_API_URL=http://localhost:8010/api/v1
export NEXT_PUBLIC_SENTRY_DSN=${NEXT_PUBLIC_SENTRY_DSN:-}
export NEXT_TELEMETRY_DISABLED=1
npx next build
exec npx next start -p "$PORT"
