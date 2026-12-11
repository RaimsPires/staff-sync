#!/usr/bin/env bash
# Mobile end-to-end run on the iOS simulator (make e2e-mobile / make screens-mobile). See README.md beside it.
#
#   mobile/.maestro/run.sh            every flow
#   mobile/.maestro/run.sh screens    only the flows tagged "screens" (the screenshot tour, no data changes)
#
# Starts the same isolated stack as the admin e2e run (admin/e2e/stack: API :8010 + worker on a fresh, seeded
# staffsync_e2e database; mail to Mailpit, files to SeaweedFS), a Metro bundler on :8082 pointed at that API, boots
# an iPhone simulator, builds and installs the dev client if it is missing, then runs Maestro. Your dev database,
# backend/.env and mobile/.env are never touched: the e2e values are passed on the command line and take precedence.
#
# Env knobs: E2E_SIMULATOR (default: a booted iPhone, else "iPhone 17"), E2E_METRO_PORT (8082), E2E_REBUILD=1 (rebuild the dev client,
# e.g. after a native dependency changed), E2E_REUSE=1 (API, worker and Metro already running: no reset, no restart).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
MOBILE="$(cd "$HERE/.." && pwd)"
ROOT="$(cd "$MOBILE/.." && pwd)"
STACK="$ROOT/admin/e2e/stack"
WORK="${TMPDIR:-/tmp}/staffsync-e2e"
SIMULATOR="${E2E_SIMULATOR:-}"
METRO_PORT="${E2E_METRO_PORT:-8082}"
API_URL="http://localhost:8010/api/v1"
BUNDLE_ID="app.staffsync.mobile"
SHOTS="$ROOT/screenshots/mobile"
MODE="${1:-all}"
mkdir -p "$WORK"

say() { printf '\033[36m[e2e-mobile]\033[0m %s\n' "$*"; }
die() { printf '\033[31m[e2e-mobile]\033[0m %s\n' "$*" >&2; exit 1; }

command -v maestro >/dev/null || die "maestro is not installed: brew install mobile-dev-inc/tap/maestro (see README.md)"
command -v xcrun >/dev/null || die "Xcode command line tools are missing"

PIDS=()
cleanup() {
  for p in "${PIDS[@]:-}"; do
    [ -n "$p" ] || continue
    pkill -P "$p" 2>/dev/null || true
    kill "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

# Wait until URL answers (and the process in $2 is still alive), or fail with the tail of log $3.
wait_for() {
  local url=$1 pid=$2 log=$3 secs=$4
  for ((i = 0; i < secs; i++)); do
    curl -fsS -o /dev/null --max-time 2 "$url" 2>/dev/null && return 0
    kill -0 "$pid" 2>/dev/null || { tail -40 "$log" >&2; die "$(basename "$log" .log) stopped before $url answered"; }
    sleep 1
  done
  tail -40 "$log" >&2
  die "$url did not answer within ${secs}s"
}

# --- backend: fresh e2e database, API :8010, worker --------------------------------------------------------
if [ -z "${E2E_REUSE:-}" ]; then
  lsof -nP -iTCP:8010 -sTCP:LISTEN >/dev/null 2>&1 && die "port 8010 is busy (an admin e2e run, or a stale API?): stop it first"
  say "API :8010 on a fresh staffsync_e2e database (log: $WORK/api.log)"
  "$STACK/api.sh" & pid=$!; PIDS+=("$pid")
  wait_for "$API_URL/health/live" "$pid" "$WORK/api.log" 300
  # e2e-only data on top of the seed: Karim's e-mail address, and Joseph's shift today moved around "now".
  docker exec -i staffsync-db psql -v ON_ERROR_STOP=1 -q -U staffsync -d staffsync_e2e <"$HERE/sql/e2e-data.sql" >/dev/null
  "$STACK/worker.sh" & PIDS+=($!)
fi

# Mailpit is shared with `make dev`: delete only the messages sent to the two e2e sign-in addresses.
for to in joseph.ewane@example.com karim.mbarga@example.com; do
  curl -fsS -o /dev/null -X DELETE "http://localhost:8025/api/v1/search?query=to:$to" || die "Mailpit (:8025) is not answering"
done

# --- simulator ---------------------------------------------------------------------------------------------
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
name = sys.argv[1]
devs = [d for rt, ds in json.load(sys.stdin)["devices"].items() if "iOS" in rt for d in ds
        if (d["name"] == name if name else d["name"].startswith("iPhone"))]
# A named simulator, or else an iPhone that is already booted, or else "iPhone 17", or else the first iPhone.
devs.sort(key=lambda d: (d["state"] != "Booted", d["name"] != "iPhone 17"))
print(devs[0]["udid"] + " " + devs[0]["name"] if devs else "")' "$SIMULATOR")
[ -n "$UDID" ] || die "no available iPhone simulator${SIMULATOR:+ named \"$SIMULATOR\"} (xcrun simctl list devices available; set E2E_SIMULATOR)"
SIMULATOR=${UDID#* }; UDID=${UDID%% *}
say "simulator $SIMULATOR ($UDID)"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
open -a Simulator --args -CurrentDeviceUDID "$UDID" || true

if [ -n "${E2E_REBUILD:-}" ] || ! xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
  say "building and installing the dev client (npx expo run:ios, takes a while the first time)"
  (cd "$MOBILE" && SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:ios --no-bundler --device "$UDID")
fi
# Fresh app state (signed out, onboarding not seen), done here rather than with Maestro's clearState so the dev
# client's settings below survive it: no developer menu at launch and no floating "tools" button (it sits over
# buttons and swallows taps). The app keeps its session, device id and "setup done" flag in the keychain, which
# outlives the app's data: reset the simulator's keychain too (as a fresh install on a new phone; this signs every app
# on this simulator out).
xcrun simctl terminate "$UDID" "$BUNDLE_ID" 2>/dev/null || true
sim_defaults() { xcrun simctl spawn "$UDID" defaults "$@" 2>/dev/null || true; }
sim_defaults delete "$BUNDLE_ID"
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" data)
rm -rf "${DATA:?}"/Documents/* "${DATA:?}"/Library/* "${DATA:?}"/tmp/*
xcrun simctl keychain "$UDID" reset
sim_defaults write "$BUNDLE_ID" EXDevMenuShowFloatingActionButton -bool NO
sim_defaults write "$BUNDLE_ID" EXDevMenuShowsAtLaunch -bool NO
sim_defaults write "$BUNDLE_ID" EXDevMenuIsOnboardingFinished -bool YES

# The phone stands at Bonanjo Tower (the seeded site, 150 m geofence) for the check-in flow.
xcrun simctl location "$UDID" set 4.0511,9.7679

# --- Metro, pointed at the e2e API ---------------------------------------------------------------------------
if [ -z "${E2E_REUSE:-}" ]; then
  lsof -nP -iTCP:"$METRO_PORT" -sTCP:LISTEN >/dev/null 2>&1 && die "port $METRO_PORT is busy: stop it or set E2E_METRO_PORT"
  say "Metro :$METRO_PORT -> $API_URL (log: $WORK/metro.log)"
  # Command-line values win over mobile/.env (Expo never overrides a variable that is already set). --clear: the
  # bundle inlines EXPO_PUBLIC_* values, so a cache from a normal `yarn start` must not be reused.
  # E2E_ALLOW_SIMULATED_LOCATION: the simulator's positions are all "simulated by software", which the check flow
  # refuses as a mock location; this dev-only switch lets them past the client gate (src/core/config/e2e.ts). The
  # position still reaches the server marked as mocked.
  (cd "$MOBILE" && exec env CI=1 EXPO_PUBLIC_API_URL="$API_URL" EXPO_PUBLIC_USE_MOCK=0 EXPO_PUBLIC_SENTRY_DSN= \
    EXPO_PUBLIC_E2E_ALLOW_SIMULATED_LOCATION=1 \
    npx expo start --dev-client --port "$METRO_PORT" --clear) >"$WORK/metro.log" 2>&1 & pid=$!; PIDS+=("$pid")
  wait_for "http://localhost:$METRO_PORT/status" "$pid" "$WORK/metro.log" 120
  # Build the bundle once now, so the app's first load does not race Maestro's timeouts.
  say "pre-building the iOS bundle"
  curl -fsS -o /dev/null --max-time 600 \
    "http://localhost:$METRO_PORT/node_modules/expo-router/entry.bundle?platform=ios&dev=true&minify=false" ||
    { tail -40 "$WORK/metro.log" >&2; die "Metro could not build the bundle"; }
fi

# --- Maestro --------------------------------------------------------------------------------------------------
# takeScreenshot only writes inside the run's output folder: copy the NN-name.png files out afterwards (also when a
# flow failed, so the screens reached so far are kept).
OUT="$WORK/maestro"
rm -rf "$SHOTS" "$OUT" && mkdir -p "$SHOTS" "$OUT"
collect() { find "$OUT" -path '*/takeScreenshot/*.png' -exec cp {} "$SHOTS/" \; 2>/dev/null || true; }
ARGS=(--udid "$UDID" --env "METRO_URL=http://localhost:$METRO_PORT" --test-output-dir "$OUT")
[ "$MODE" = screens ] && ARGS+=(--include-tags screens)
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_NO_UPDATE_NOTIFICATION=1
say "maestro test ($MODE)"
cd "$HERE"
status=0
maestro test "${ARGS[@]}" . || status=$?
collect
say "screenshots: $(find "$SHOTS" -name '*.png' | wc -l | tr -d ' ') in ${SHOTS#"$ROOT"/} (Maestro logs: $OUT)"
exit "$status"
