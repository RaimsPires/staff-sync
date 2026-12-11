#!/usr/bin/env bash
# Backup drill on the local dev DB: dump it, restore into a scratch database in the same server, compare the row count
# of every table, drop the scratch database. Exits non-zero on any difference. (`make backup-restore-test`)
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib/pg.sh
pg_load_env

# This drill creates and drops a scratch database on the server it connects to: only ever run it against a local one.
if [ "${BACKUP_TEST_ALLOW_REMOTE:-}" != 1 ]; then
  for v in PGHOSTADDR PGSERVICE PGSERVICEFILE; do
    if [ -n "${!v:-}" ]; then
      echo "Refusing to run: $v is set and can point libpq at a server other than '$PGHOST'." >&2
      echo "Unset it, or set BACKUP_TEST_ALLOW_REMOTE=1 to override." >&2
      exit 1
    fi
  done
fi
case "$PGHOST" in
  localhost|127.0.0.1|::1|"[::1]") ;;
  *)
    if [ "${BACKUP_TEST_ALLOW_REMOTE:-}" != 1 ]; then
      echo "Refusing to run: target host '$PGHOST' is not local (localhost, 127.0.0.1, ::1)." >&2
      echo "This drill creates and drops a scratch database there. Set BACKUP_TEST_ALLOW_REMOTE=1 to override." >&2
      exit 1
    fi ;;
esac

SCRATCH=staffsync_restore_test
DIR=$(mktemp -d)
SRC_DB=$PGDATABASE
cleanup() { PGDATABASE=postgres pg_run psql -qX -c "DROP DATABASE IF EXISTS $SCRATCH" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

COUNTS="select format('%I.%I', table_schema, table_name),
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
  order by 1"

./scripts/db-backup.sh "$DIR/test.dump"
PGDATABASE=postgres pg_run psql -qX -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $SCRATCH" -c "CREATE DATABASE $SCRATCH"
echo "Restoring into scratch database $SCRATCH"
PGDATABASE=$SCRATCH pg_run pg_restore --exit-on-error --no-password --dbname="$SCRATCH" < "$DIR/test.dump"

PGDATABASE=$SRC_DB pg_run psql -qAtX -F ' ' -c "$COUNTS" > "$DIR/before.txt"
PGDATABASE=$SCRATCH pg_run psql -qAtX -F ' ' -c "$COUNTS" > "$DIR/after.txt"

tables=$(wc -l < "$DIR/before.txt" | tr -d ' ')
rows=$(awk '{s+=$2} END{print s+0}' "$DIR/before.txt")
if diff -u "$DIR/before.txt" "$DIR/after.txt"; then
  echo "OK: $tables tables, $rows rows, identical row counts after restore."
else
  echo "FAIL: row counts differ after restore (diff above)." >&2
  exit 1
fi
