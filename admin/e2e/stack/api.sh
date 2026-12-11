#!/usr/bin/env bash
# Playwright webServer #1: fresh e2e database (drop, create, migrate, seed), then the API on :8010.
set -euo pipefail
source "$(dirname "$0")/env.sh"
log_to api

cd "$BACKEND"
docker compose up -d --wait db redis mailpit seaweedfs
psql_owner() { docker exec -i staffsync-db psql -v ON_ERROR_STOP=1 -q -U staffsync -d staffsync "$@"; }
psql_owner -c "DROP DATABASE IF EXISTS $E2E_DB WITH (FORCE)"
psql_owner -c "CREATE DATABASE $E2E_DB"
psql_owner -c "GRANT CONNECT ON DATABASE $E2E_DB TO staffsync_app"
docker exec staffsync-redis redis-cli -n "$E2E_REDIS_DB" FLUSHDB >/dev/null

# alembic.ini's script_location is relative to backend/, and we run from the scratch directory (no backend/.env).
backend python -c "import sys; from alembic import command; from alembic.config import Config
c = Config(sys.argv[1] + '/alembic.ini'); c.set_main_option('script_location', sys.argv[1] + '/src/staffsync/migrations')
command.upgrade(c, 'head')" "$BACKEND"
backend python "$BACKEND/scripts/seed_dev.py"
exec env -C "$E2E_WORKDIR" uv run --project "$BACKEND" uvicorn staffsync.main:app --host 127.0.0.1 --port 8010
