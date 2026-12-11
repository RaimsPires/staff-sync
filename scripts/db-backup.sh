#!/usr/bin/env bash
# Dump a database in pg_dump's custom format (compressed; restore with scripts/db-restore.sh).
#
#   ./scripts/db-backup.sh                      local dev DB -> backups/staffsync-<UTC time>.dump
#   ./scripts/db-backup.sh path/to/file.dump
#   DATABASE_URL=postgresql://owner:...@host:5432/staffsync ./scripts/db-backup.sh    (or PGHOST/PGUSER/... env)
#
# Use the owner role (MIGRATION_DATABASE_URL in production), not the app role: row-level security would hide rows.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib/pg.sh
pg_load_env

OUT=${1:-backups/staffsync-$(date -u +%Y%m%dT%H%M%SZ).dump}
mkdir -p "$(dirname "$OUT")"
echo "Backing up $(pg_target) -> $OUT"
tmp="$OUT.partial"
trap 'rm -f "$tmp"' EXIT
pg_run pg_dump --format=custom --compress=6 --no-password > "$tmp"
mv "$tmp" "$OUT"
trap - EXIT
echo "Done: $OUT ($(du -h "$OUT" | cut -f1))"
