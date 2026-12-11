#!/usr/bin/env bash
# Restore a pg_dump custom-format file (from scripts/db-backup.sh) into a database.
#
#   ./scripts/db-restore.sh backups/x.dump              into the local dev DB (asks first)
#   ./scripts/db-restore.sh backups/x.dump --yes        no question (scripts, CI)
#   DATABASE_URL=postgresql://owner:...@host:5432/staffsync ./scripts/db-restore.sh backups/x.dump
#
# Existing objects in the target are dropped and recreated (--clean --if-exists); stop the API and the worker first.
# Restoring into a new, empty database is the safer drill: create it, point DATABASE_URL at it, then switch over.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib/pg.sh

FILE=${1:-}
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "usage: $0 <file.dump> [--yes]" >&2; exit 64; }
pg_load_env

if [ "${2:-}" != "--yes" ]; then
  read -r -p "Replace the contents of $(pg_target) with $FILE? [y/N] " ok
  [[ "$ok" =~ ^[yY]$ ]] || { echo "Aborted."; exit 1; }
fi
echo "Restoring $FILE -> $(pg_target)"
pg_run pg_restore --clean --if-exists --exit-on-error --no-password --dbname="$PGDATABASE" ${PG_RESTORE_ARGS:-} < "$FILE"
echo "Done."
