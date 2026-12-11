# Shared by db-backup.sh, db-restore.sh and backup-restore-test.sh. Source it; do not run it.
#
# Connection, in order: DATABASE_URL (the backend's; a "+asyncpg" driver suffix is dropped), else the standard PG* env
# (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE), else the local dev database (docker compose, port 5433).
# The password only ever travels in PGPASSWORD (never on a command line or in the output).
#
# Tools: the host's pg_dump/pg_restore/psql when installed (they must be at least the server's major version), else
# the same tools inside the local Postgres container (PG_CONTAINER, default staffsync-db), for a database on this machine.

pg_load_env() {
  if [ -n "${DATABASE_URL:-}" ]; then
    eval "$(DATABASE_URL="$DATABASE_URL" python3 - <<'PY'
import os, shlex
from urllib.parse import urlsplit, unquote
u = urlsplit(os.environ["DATABASE_URL"])
if not u.scheme.startswith("postgres"):
    raise SystemExit("DATABASE_URL is not a postgres URL")
for k, v in (("PGHOST", u.hostname or "localhost"), ("PGPORT", str(u.port or 5432)), ("PGUSER", unquote(u.username or "")),
             ("PGPASSWORD", unquote(u.password or "")), ("PGDATABASE", u.path.lstrip("/"))):
    print(f"export {k}={shlex.quote(v)}")
PY
)"
  elif [ -z "${PGHOST:-}${PGDATABASE:-}" ]; then
    # Local dev defaults (docker compose); the owner role, so the dump includes every row regardless of row-level security.
    export PGHOST=localhost PGPORT=5433 PGUSER=staffsync PGPASSWORD=staffsync PGDATABASE=staffsync
  fi
  export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-${USER:-postgres}}" PGDATABASE="${PGDATABASE:-$PGUSER}"
  PG_CONTAINER="${PG_CONTAINER:-staffsync-db}"
}

pg_target() { echo "$PGUSER@$PGHOST:$PGPORT/$PGDATABASE"; }  # safe to print: no password

# pg_run <tool> [args...]: run pg_dump / pg_restore / psql against the connection above. stdin/stdout pass through.
pg_run() {
  local tool=$1; shift
  if command -v "$tool" >/dev/null 2>&1; then
    "$tool" "$@"
  elif [[ "$PGHOST" =~ ^(localhost|127\.0\.0\.1)$ ]] && docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null | grep -q true; then
    # Inside the container the server listens on 127.0.0.1:5432 whatever the published port is. `-e NAME` (no value)
    # copies the variable from this environment, so the password is not on the docker command line.
    PGHOST=127.0.0.1 PGPORT=5432 docker exec -i -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE \
      "$PG_CONTAINER" "$tool" "$@"
  else
    echo "$tool is not installed and $PG_CONTAINER is not running for $PGHOST; install the PostgreSQL client tools" >&2
    return 127
  fi
}
