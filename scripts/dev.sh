#!/usr/bin/env bash
# One command for the whole stack: Postgres + Redis + Mailpit + SeaweedFS (S3) + GlitchTip (local Sentry), migrations, API,
# worker and the admin dashboard.
# The mobile app runs separately (it needs a device or simulator): see the line printed at the end.
#
#   ./scripts/dev.sh            API and admin on localhost
#   ./scripts/dev.sh --seed     also load the demo company (once, on an empty database)
#   ./scripts/dev.sh --lan      listen on the LAN so a phone can reach the API; writes mobile/.env
#   ./scripts/dev.sh --no-sentry   skip the local GlitchTip (compose profile `observability`)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD

SEED=0; HOST=127.0.0.1; PROFILE=(--profile observability)
ADMIN_PORT=${PORT:-3000}   # `next dev` (admin's `yarn dev`) listens on $PORT, or 3000 by default
for arg in "$@"; do
  case $arg in
    --seed) SEED=1 ;;
    --lan) HOST=0.0.0.0 ;;
    --no-sentry) PROFILE=() ;;
    *) echo "unknown option: $arg" >&2; exit 1 ;;
  esac
done

command -v uv >/dev/null || { echo "uv is required (https://docs.astral.sh/uv/)" >&2; exit 1; }
command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }

cd "$ROOT/backend"
[ -f .env ] || cp .env.example .env
docker compose ${PROFILE[@]+"${PROFILE[@]}"} up -d --wait  # (bash 3.2-safe empty array)
uv run alembic upgrade head
if [ "$SEED" = 1 ]; then uv run python scripts/seed_dev.py || true; fi

cd "$ROOT/admin"
[ -d node_modules ] || yarn install

PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT INT TERM

cd "$ROOT/backend"
uv run uvicorn staffsync.main:app --reload --reload-dir src --host "$HOST" --port 8000 & PIDS+=($!)
uv run arq staffsync.workers.settings.WorkerSettings & PIDS+=($!)
cd "$ROOT/admin"
yarn dev & PIDS+=($!)

if [ "$HOST" = 0.0.0.0 ]; then
  IP=$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)
  if [ -n "$IP" ]; then
    printf 'EXPO_PUBLIC_API_URL=http://%s:8000/api/v1\nEXPO_PUBLIC_USE_MOCK=0\nEXPO_PUBLIC_WEB_URL=http://%s:%s\n' "$IP" "$IP" "$ADMIN_PORT" > "$ROOT/mobile/.env"
    echo "mobile/.env now points at http://$IP:8000/api/v1 (dashboard http://$IP:$ADMIN_PORT)"
  fi
fi

cat <<MSG

  API      http://localhost:8000/api/v1/docs
  Admin    http://localhost:$ADMIN_PORT   (admin@admin.com / admin12345 after --seed)
  Mail     http://localhost:8025   (Mailpit: every e-mail the API sends, with SMTP_HOST=localhost SMTP_PORT=1025)
  Files    http://localhost:8333/staffsync   (SeaweedFS S3 bucket, with R2_ENDPOINT_URL=http://localhost:8333 R2_BUCKET=staffsync)
  Errors   http://localhost:8001   (GlitchTip; \`make sentry-bootstrap\` prints the login and the DSNs; skip with --no-sentry)
  Mobile   cd mobile && npx expo run:ios      (first run, or after adding native packages)
          cd mobile && npx expo start        (later runs)
  Stop     Ctrl+C

MSG
wait
