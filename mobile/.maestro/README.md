# Mobile end-to-end tests (Maestro, iOS simulator)

```bash
make e2e-mobile      # every flow (sign-in, check-in, leave request, chat message, …) + screenshots
make screens-mobile  # only the flows tagged "screens": sign-in, setup and read-only screens → screenshots/mobile/NN-name.png
```

Needs Xcode with an iOS simulator runtime, Docker, `uv`, the mobile `node_modules`, and Maestro
(`brew install mobile-dev-inc/tap/maestro`, the official mobile.dev tap; it needs Java 17 or newer).

**What `run.sh` does**, beside a running `make dev`, never instead of it:

- starts the admin e2e stack (`admin/e2e/stack/api.sh` + `worker.sh`): a fresh, seeded `staffsync_e2e` database, the
  API on :8010, mail to Mailpit, files to SeaweedFS. So it cannot run at the same time as `make e2e-admin`;
- adds e2e-only data to that database (`sql/e2e-data.sql`): Karim (site manager) gets an e-mail address, and
  Joseph's shift today is moved to start 30 minutes before the run, so check-in works at any time of day;
- deletes the Mailpit messages sent to the two e2e addresses (Mailpit is shared with `make dev`);
- uses its own simulator, **"StaffSync E2E"** (created on the first run with `xcrun simctl create`: iPhone 17 Pro and
  the newest iOS runtime, or `E2E_DEVICE_TYPE` / `E2E_RUNTIME`), never the one you have open. `E2E_SIMULATOR="<name or
  UDID>"` picks another one explicitly; its app data and keychain are then wiped too. It boots it and installs the dev
  client if it is missing: the one already built in Xcode's DerivedData (`StaffSync.app`, from `npx expo run:ios`) if
  there is one, else it builds it with `npx expo run:ios` (`E2E_REBUILD=1` forces a build, e.g. after a native
  dependency changed). The first build takes a long time;
- starts the app from scratch: wipes its data and **resets the simulator's keychain** (the app keeps its session and
  "setup done" flag there; this signs every app on that e2e simulator out), and turns off the dev client's menu at launch
  and its floating tools button (it covers buttons and swallows taps);
- sets the simulator's location to Bonanjo Tower, the seeded site;
- starts Metro on :8082 with `EXPO_PUBLIC_API_URL=http://localhost:8010/api/v1`, no Sentry DSN and
  `EXPO_PUBLIC_E2E_ALLOW_SIMULATED_LOCATION=1` on the command line (they win over `mobile/.env`, which is never
  edited). iOS marks every simulator position as simulated, which the check flow refuses as a mock location; that
  dev-only switch (ignored in release builds, `src/core/config/e2e.ts`) lets it past the app's gate. The server still
  gets the position marked as mocked, so the check-in is recorded and flagged for review;
- runs `maestro test` on this folder and copies the screenshots to `screenshots/mobile/` (git-ignored).

Logs: `$TMPDIR/staffsync-e2e/{api,worker,metro}.log`; Maestro's own output and failure screenshots in
`$TMPDIR/staffsync-e2e/maestro/`.

**Flows** run in the order of `config.yaml` and share one app session: `01-sign-in` signs Joseph in (e-mail + password,
then the 6-digit code read from Mailpit by `scripts/read-code.js`), the next flows reuse his session, `11-sign-out`
signs him out, and `12-manager` does the same for Karim. Shared steps are in `subflows/`.

**Clock.** The seeded shifts run 08:00–17:00 Africa/Douala at the real time. Flows do not depend on it: Joseph's
shift today is moved around the run's start (above), check-in must end recorded and flagged (the position is simulated), and the leave
request picks the 15th–16th two months ahead.

**Sign-in** uses the Email tab (the phone field reformats as you type, which drops characters typed by Maestro) and
types the e-mail, then the password with the keyboard still open (the field must stay reachable above it). iOS's "Save
Password?" sheet is invisible to Maestro; the flow taps "Not Now" by position when the app seems empty.

**While writing flows:** start the stack and Metro once (run `run.sh` and stop it after the bundle is built, or the
commands in it by hand), then `E2E_REUSE=1 mobile/.maestro/run.sh`, or `maestro test mobile/.maestro/05-schedule.yaml`
for one flow (flows after `01-sign-in` expect a signed-in app). `maestro hierarchy` prints what is on screen.
