#!/usr/bin/env bash
# Mobile end-to-end run on the iOS simulator (make e2e-mobile / make screens-mobile). See README.md beside it.
#
#   mobile/.maestro/run.sh            every flow
#   mobile/.maestro/run.sh screens    only the flows tagged "screens" (the screenshot tour: sign-in, setup and
#                                     read-only screens; no check-in, leave request or chat message)
#
# Starts the same isolated stack as the admin e2e run (admin/e2e/stack: API :8010 + worker on a fresh, seeded
# staffsync_e2e database; mail to Mailpit, files to SeaweedFS), a Metro bundler on :8082 pointed at that API, boots
# a dedicated "StaffSync E2E" simulator (created if missing), installs the dev client if it is missing, then runs
# Maestro. Your dev database, backend/.env and mobile/.env are never touched: the e2e values are passed on the
# command line and take precedence.
#
# Env knobs: E2E_SIMULATOR (name or UDID of the simulator to use instead; its app data and keychain are wiped),
# E2E_DEVICE_TYPE / E2E_RUNTIME (for creating "StaffSync E2E"; default iPhone 17 Pro, newest iOS runtime),
# E2E_METRO_PORT (8082), E2E_REBUILD=1 (rebuild the dev client, e.g. after a native dependency changed),
# E2E_REUSE=1 (API, worker and Metro already running: no reset, no restart).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
MOBILE="$(cd "$HERE/.." && pwd)"
ROOT="$(cd "$MOBILE/.." && pwd)"
STACK="$ROOT/admin/e2e/stack"
WORK="${TMPDIR:-/tmp}/staffsync-e2e"
DEFAULT_SIMULATOR="StaffSync E2E"
SIMULATOR="${E2E_SIMULATOR:-$DEFAULT_SIMULATOR}"
DEVICE_TYPE="${E2E_DEVICE_TYPE:-com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro}"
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
# The run wipes the app's data and resets the keychain of the simulator it uses, so it never picks one on its own:
# it uses a dedicated "StaffSync E2E" device (created on first use), or exactly the one E2E_SIMULATOR names.
find_sim() {
  xcrun simctl list devices available -j | python3 -c '
import json, sys
key = sys.argv[1]
devs = [d for rt, ds in json.load(sys.stdin)["devices"].items() if "iOS" in rt for d in ds
        if key in (d["name"], d["udid"])]
print(devs[0]["udid"] if devs else "")' "$1"
}
UDID=$(find_sim "$SIMULATOR")
if [ -z "$UDID" ]; then
  [ "$SIMULATOR" = "$DEFAULT_SIMULATOR" ] || die "no available simulator named \"$SIMULATOR\" (xcrun simctl list devices available)"
  RUNTIME="${E2E_RUNTIME:-$(xcrun simctl list runtimes available -j | python3 -c '
import json, sys
rts = [r for r in json.load(sys.stdin)["runtimes"] if r.get("platform") == "iOS" and r["isAvailable"]]
rts.sort(key=lambda r: [int(x) for x in r["version"].split(".")])
print(rts[-1]["identifier"] if rts else "")')}"
  [ -n "$RUNTIME" ] || die "no iOS simulator runtime installed (Xcode > Settings > Components)"
  say "creating the \"$SIMULATOR\" simulator ($DEVICE_TYPE, $RUNTIME)"
  UDID=$(xcrun simctl create "$SIMULATOR" "$DEVICE_TYPE" "$RUNTIME")
fi
say "simulator $SIMULATOR ($UDID)"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
# A freshly created simulator runs mediaanalysisd (it indexes the sample photos) at 300%+ CPU for a long time, which
# starves Maestro's driver and the app on a slow machine. Nothing here uses it.
xcrun simctl spawn "$UDID" launchctl bootout system/com.apple.mediaanalysisd >/dev/null 2>&1 || true
open -a Simulator --args -CurrentDeviceUDID "$UDID" || true

if [ -n "${E2E_REBUILD:-}" ] || ! xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
  # A dev client already built for the simulator (by `expo run:ios` or xcodebuild) is reused: it only needs Metro.
  APP=""
  [ -n "${E2E_REBUILD:-}" ] || APP=$(ls -td "$HOME"/Library/Developer/Xcode/DerivedData/StaffSync-*/Build/Products/Debug-iphonesimulator/StaffSync.app 2>/dev/null | head -1 || true)
  if [ -n "$APP" ]; then
    say "installing the dev client already built at $APP"
    xcrun simctl install "$UDID" "$APP"
  else
    say "building and installing the dev client (npx expo run:ios, takes a while the first time)"
    (cd "$MOBILE" && SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:ios --no-bundler --device "$UDID")
  fi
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
  # The URL is the one the dev client itself will ask for (from Metro's manifest): any other variant is a
  # different bundle, so the app would still wait for its own build (minutes on a slow machine).
  BUNDLE_URL=$(curl -fsS --max-time 60 -H "expo-platform: ios" -H "Accept: application/expo+json,application/json" \
    "http://localhost:$METRO_PORT/" 2>/dev/null |
    python3 -c 'import re, sys; m = re.search(r"\"launchAsset\":\{[^}]*?\"url\":\"([^\"]+)\"", sys.stdin.read()); print(m.group(1) if m else "")' || true)
  BUNDLE_URL=${BUNDLE_URL:-"http://localhost:$METRO_PORT/node_modules/expo-router/entry.bundle?platform=ios&dev=true&minify=false"}
  curl -fsS -o /dev/null --max-time 900 "$BUNDLE_URL" ||
    { tail -40 "$WORK/metro.log" >&2; die "Metro could not build the bundle"; }
fi

# --- Maestro --------------------------------------------------------------------------------------------------
# takeScreenshot only writes inside the run's output folder: copy the NN-name.png files out afterwards (also when a
# flow failed, so the screens reached so far are kept).
OUT="$WORK/maestro"
rm -rf "$SHOTS" "$OUT" && mkdir -p "$SHOTS" "$OUT"
collect() { find "$OUT" -path '*/takeScreenshot/*.png' -exec cp {} "$SHOTS/" \; 2>/dev/null || true; }
ARGS=(--udid "$UDID" --env "METRO_URL=http://localhost:$METRO_PORT" --test-output-dir "$OUT")
# Maestro ignores flowsOrder when it filters by tag, and the flows share one session (sign-in first). So the screens
# run uses a copy of this folder holding only the "screens" flows, with their own config and order.
WS="$HERE"
if [ "$MODE" = screens ]; then
  WS="$WORK/screens-workspace"
  rm -rf "$WS" && cp -R "$HERE" "$WS"
  python3 - "$WS" <<'PY'
import glob, os, re, sys
ws = sys.argv[1]
keep = []
for f in sorted(glob.glob(os.path.join(ws, "[0-9][0-9]-*.yaml"))):
    name = os.path.basename(f)[:-5]
    head = open(f).read().split("\n---", 1)[0]
    if re.search(r"^tags:.*\bscreens\b", head, re.M):
        keep.append(name)
    else:
        os.remove(f)
open(os.path.join(ws, "config.yaml"), "w").write(
    'flows:\n  - "*.yaml"\nexecutionOrder:\n  continueOnFailure: false\n  flowsOrder:\n'
    + "".join("    - %s\n" % n for n in keep))
PY
fi
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_NO_UPDATE_NOTIFICATION=1
# The first start on a new simulator builds and installs Maestro's iOS driver, which is slow on a loaded machine.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=${MAESTRO_DRIVER_STARTUP_TIMEOUT:-600000}
say "maestro test ($MODE)"
cd "$WS"
# Maestro can exit 0 with failed flows when it ran several (a flow that fails after the sequence aborted): count the
# "n/m Flows Failed" summary and any [Failed] line as a failure too.
set +e
maestro test "${ARGS[@]}" . 2>&1 | tee "$WORK/maestro.out"
status=${PIPESTATUS[0]}
set -e
if [ "$status" -eq 0 ] && grep -qaE '\[Failed\]|Flows Failed' "$WORK/maestro.out"; then status=1; fi
collect
say "screenshots: $(find "$SHOTS" -name '*.png' | wc -l | tr -d ' ') in ${SHOTS#"$ROOT"/} (Maestro logs: $OUT)"
exit "$status"
