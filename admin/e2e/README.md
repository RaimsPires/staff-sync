# Admin end-to-end tests (Playwright)

```bash
make e2e-admin      # every flow, the screenshot tour, then the GlitchTip check
make screens-admin  # only the screenshot tour → screenshots/admin/NN-name.png
```

Needs Docker, `uv` and the admin's `node_modules`. The first run downloads Chromium (`npx playwright install chromium`).

**What it starts** (playwright.config.ts `webServer`, scripts in `e2e/stack/`), beside a running `make dev`, never instead of it:

- `docker compose up -d --wait db redis mailpit seaweedfs` in `backend/`;
- a fresh `staffsync_e2e` database in the same Postgres (dropped, created, migrated, seeded with `backend/scripts/seed_dev.py` on every run), Redis db 7;
- the API on :8010 and the arq worker, run from a scratch folder so `backend/.env` is never read (mail → Mailpit, files → SeaweedFS);
- the admin built into `.next-e2e` and served on :3010.

Your dev database, `backend/.env` and `admin/.env.local` are not touched. Logs: `$TMPDIR/staffsync-e2e/{api,worker,admin-3010}.log`.
Mailpit is shared with `make dev`: tests delete only the messages sent to their own addresses.

**Clock.** The seeded shifts run 08:00–17:00 Africa/Douala at the server's real time; today's exist even when you run after
17:00. Tests never rely on a shift being live:
they create their own data (e.g. a manual record five days back), and date checks pin the browser clock (`page.clock`).

**GlitchTip check** (`playwright.sentry.config.ts`, `e2e/sentry.spec.ts`): with GlitchTip up (`make sentry-up`), it
builds the admin with the "admin" project's DSN on :3011, throws an error in the page and finds it through GlitchTip's
API. Otherwise it is skipped with a message.

**While writing tests:** start the three scripts in `e2e/stack/` yourself, then `E2E_REUSE=1 npx playwright test <file>`
(the database is not reset then). Report: `npx playwright show-report`; traces of failures are in `test-results/`.

Mark an app bug a test finds with `test.fixme` and a one-line reason above it (none at the moment).
