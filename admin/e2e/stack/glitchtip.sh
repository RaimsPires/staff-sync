#!/usr/bin/env bash
# For the Sentry spec: if the local GlitchTip (`make sentry-up`) answers, make sure its login, org and projects exist
# (the same script as `make sentry-bootstrap`), make an API token that can read events, and print one JSON line:
#   {"dsn": "<admin project DSN>", "token": "<API token>"}
# Prints nothing and exits 0 when GlitchTip is not running. DEV-ONLY values for the local instance.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
curl -fsS -o /dev/null --max-time 3 http://localhost:8001/_health/ 2>/dev/null || exit 0
cd "$ROOT/backend"
docker compose --profile observability exec -T glitchtip-web sh -c 'python manage.py shell' 2>/dev/null <<'PY' | grep '^{' | tail -1
import json, subprocess
exec(open("/bootstrap/glitchtip_bootstrap.py").read())  # login, org, team, projects (prints their DSNs; we only keep the JSON)
from apps.api_tokens.models import APIToken
admin = Project.objects.get(slug="admin", organization=org)
token = APIToken.objects.filter(user=user, label="e2e").first() or APIToken.objects.create(user=user, label="e2e")
token.add_permissions(["org:read", "project:read", "event:read"])
print(json.dumps({"dsn": ProjectKey.objects.filter(project=admin).first().get_dsn(), "token": token.token}))
PY
