#!/usr/bin/env bash
# Playwright webServer #2: the arq worker on the e2e Redis db (sends the invitation e-mails to Mailpit).
set -euo pipefail
source "$(dirname "$0")/env.sh"
log_to worker
cd "$E2E_WORKDIR"
exec uv run --project "$BACKEND" arq staffsync.workers.settings.WorkerSettings
