# Run locally what CI runs (.github/workflows/ci.yml).
#
#   make ci            everything CI checks (backend, admin, mobile, secrets); audits are informational
#   make backend       ruff + single alembic head + pytest (uses the backend's docker compose on 5433/6380)
#   make backend-test-isolated   pytest on throwaway Postgres/Redis on spare ports, for when 5433/6380 are taken
#   make admin | mobile | secrets | audit
#   make setup         start Postgres + Redis, run the migrations, load the demo company
#   make db-up | migrate | seed | reset | db-down | dev
#   make e2e-admin     admin Playwright tests + screenshots (own stack: API :8010, admin :3010, DB staffsync_e2e)
#   make screens-admin only the admin screenshot tour, into screenshots/admin/
#   make e2e-mobile    mobile Maestro flows on the iOS simulator + screenshots (same e2e stack, Metro :8082)
#   make screens-mobile only the mobile screenshot tour, into screenshots/mobile/
#   make screens       admin tour, then mobile tour (one after the other: shared port 8010 and DB), then the gallery
#   make gallery       only rebuild screenshots/index.html from the existing images
#   make sentry-up | sentry-bootstrap      local GlitchTip (Sentry-compatible) on :8001 and its DSNs
#   make db-backup | db-restore FILE=... | backup-restore-test
#   make help          list targets

.DEFAULT_GOAL := help
SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c

BACKEND := backend
ADMIN := admin
MOBILE := mobile

# Spare ports and container names for backend-test-isolated.
TEST_PG_PORT ?= 25433
TEST_REDIS_PORT ?= 26380
ISO_PG := staffsync-ci-pg
ISO_REDIS := staffsync-ci-redis

.PHONY: help ci install backend backend-lint backend-heads backend-test backend-test-isolated \
        admin mobile secrets audit audit-backend audit-admin audit-mobile clean-isolated \
        setup db-up migrate seed reset report-site-manager-gaps db-down dev \
        sentry-up sentry-bootstrap db-backup db-restore backup-restore-test e2e-admin screens-admin \
        e2e-mobile screens-mobile screens gallery scripts-test

help: ## list targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-24s\033[0m %s\n",$$1,$$2}'

ci: backend admin mobile scripts-test secrets ## run every CI check (stops at the first failure)
	@-$(MAKE) --no-print-directory audit
	@echo "CI checks passed (audit results above are informational)."

install: ## install dependencies for all three packages from the lockfiles
	cd $(BACKEND) && uv sync --frozen
	cd $(ADMIN) && yarn install --frozen-lockfile
	cd $(MOBILE) && yarn install --frozen-lockfile

# --- backend -----------------------------------------------------------------------------------------
backend: backend-lint backend-heads backend-test ## ruff, single alembic head, pytest

backend-lint: ## ruff
	cd $(BACKEND) && uv run ruff check src tests

backend-heads: ## fail if alembic has more than one head
	@cd $(BACKEND) && n=$$(uv run alembic heads | grep -c '(head)'); \
	  if [ "$$n" != "1" ]; then echo "alembic: $$n heads, expected 1"; exit 1; fi; echo "alembic: single head"

backend-test: ## pytest against the backend's docker compose Postgres/Redis (ports 5433/6380)
	cd $(BACKEND) && docker compose up -d --wait && uv run pytest

backend-test-isolated: ## pytest on throwaway Postgres/Redis on TEST_PG_PORT/TEST_REDIS_PORT, removed afterwards
	@$(MAKE) --no-print-directory clean-isolated
	docker run -d --name $(ISO_PG) -e POSTGRES_USER=staffsync -e POSTGRES_PASSWORD=staffsync -e POSTGRES_DB=staffsync \
	  -p 127.0.0.1:$(TEST_PG_PORT):5432 -v "$(CURDIR)/$(BACKEND)/docker/01-app-role.sql:/docker-entrypoint-initdb.d/01-app-role.sql:ro" \
	  postgis/postgis:16-3.4 >/dev/null
	docker run -d --name $(ISO_REDIS) -p 127.0.0.1:$(TEST_REDIS_PORT):6379 redis:7 >/dev/null
	@# The image runs its init script on a socket-only temporary server, then restarts. Checking over TCP and for the
	@# app role only succeeds on the final server.
	@until docker exec $(ISO_PG) psql -h 127.0.0.1 -U staffsync -d staffsync -tAc "select 1 from pg_roles where rolname='staffsync_app'" 2>/dev/null | grep -q 1; do sleep 1; done
	cd $(BACKEND) && TEST_PG_PORT=$(TEST_PG_PORT) TEST_REDIS_PORT=$(TEST_REDIS_PORT) uv run pytest $(PYTEST_ARGS) && status=0 || status=$$?; \
	  cd .. &&$(MAKE) --no-print-directory clean-isolated; exit $$status

clean-isolated: ## remove the throwaway test containers
	@docker rm -f $(ISO_PG) $(ISO_REDIS) >/dev/null 2>&1 || true

# --- local dev ---------------------------------------------------------------------------------------
setup: seed ## start Postgres + Redis, run the migrations, load the demo company

db-up: ## start Postgres, Redis, Mailpit and SeaweedFS (docker compose, ports 5433/6380, 1025/8025, 8333)
	cd $(BACKEND) && docker compose up -d --wait

migrate: db-up ## apply the database migrations (creates backend/.env from the example if missing)
	cd $(BACKEND) && { [ -f .env ] || cp .env.example .env; } && uv run alembic upgrade head

seed: migrate ## load the demo company (admin@admin.com / admin12345); skipped if it already exists
	cd $(BACKEND) && uv run python scripts/seed_dev.py

report-site-manager-gaps: ## list site managers whose roles lack the site-manager powers (read-only)
	cd $(BACKEND) && uv run python scripts/report_site_manager_gaps.py

reset: ## wipe the dev containers' data (database, Redis, Mailpit, SeaweedFS files, GlitchTip); run `make seed` afterwards
	cd $(BACKEND) && docker compose --profile observability down -v

db-down: ## stop every dev container, GlitchTip included (data is kept)
	cd $(BACKEND) && docker compose --profile observability down

# --- error tracking (local GlitchTip) -----------------------------------------------------------------
sentry-up: ## start the local GlitchTip (Sentry-compatible) on http://localhost:8001
	cd $(BACKEND) && docker compose --profile observability up -d --wait glitchtip-web

sentry-bootstrap: sentry-up ## create the GlitchTip login, org and backend/admin/mobile projects; print their DSNs
	@cd $(BACKEND) && out=$$(docker compose --profile observability exec -T glitchtip-web \
	  sh -c 'python manage.py shell < /bootstrap/glitchtip_bootstrap.py') \
	  || { echo "sentry-bootstrap FAILED: the bootstrap script errored. Its output:" >&2; echo "$$out" >&2; exit 1; }; \
	  echo "$$out" | grep -E '^(GlitchTip|backend|admin|mobile) ' \
	  || { echo "sentry-bootstrap FAILED: no GlitchTip/DSN lines in the bootstrap output:" >&2; echo "$$out" >&2; exit 1; }
	@echo "Paste them into: backend/.env SENTRY_DSN, admin/.env.local NEXT_PUBLIC_SENTRY_DSN, mobile/.env EXPO_PUBLIC_SENTRY_DSN"

# --- backups -----------------------------------------------------------------------------------------
db-backup: ## pg_dump (custom format) of DATABASE_URL / PG* env, default the local dev DB, into backups/
	./scripts/db-backup.sh

db-restore: ## restore FILE=backups/x.dump into DATABASE_URL / PG* env (asks before overwriting)
	./scripts/db-restore.sh "$(FILE)"

backup-restore-test: db-up ## dump the dev DB, restore into a scratch DB, compare per-table row counts, drop it
	./scripts/backup-restore-test.sh

dev: ## whole stack: containers, migrations, API, worker and admin (Ctrl+C stops it)
	./scripts/dev.sh

# --- admin -------------------------------------------------------------------------------------------
admin: ## typecheck, lint, i18n check, unit checks, production build
	cd $(ADMIN) && yarn typecheck && yarn lint && yarn i18n:check && yarn test && yarn build

e2e-admin: ## admin end-to-end tests and screenshots on a separate e2e stack (never your dev DB); see admin/e2e/README.md
	cd $(ADMIN) && npx playwright install chromium && npx playwright test
	@# The error-reporting check needs the local GlitchTip (`make sentry-up`); it skips itself when that is down.
	cd $(ADMIN) && npx playwright test -c playwright.sentry.config.ts

screens-admin: ## only the admin screenshot tour, into screenshots/admin/NN-name.png
	cd $(ADMIN) && npx playwright install chromium && npx playwright test e2e/screens.spec.ts

# --- mobile ------------------------------------------------------------------------------------------
mobile: ## typecheck, lint, jest
	cd $(MOBILE) && yarn typecheck && yarn lint && yarn test --ci

e2e-mobile: ## mobile Maestro flows on the iOS simulator + screenshots (own e2e stack, never your dev DB); see mobile/.maestro/README.md
	./$(MOBILE)/.maestro/run.sh

screens-mobile: ## only the mobile screenshot tour (sign-in, setup and read-only screens), into screenshots/mobile/NN-name.png
	./$(MOBILE)/.maestro/run.sh screens

screens: ## both screenshot tours, one after the other (they share port 8010 and the e2e DB), then the gallery
	$(MAKE) screens-admin
	$(MAKE) screens-mobile
	$(MAKE) gallery

scripts-test: ## unit tests for the repo scripts (file named: `node --test scripts/` fails on Node 22)
	node --test scripts/build-gallery.test.mjs

gallery: ## build screenshots/index.html from the images already in screenshots/admin and screenshots/mobile
	node scripts/build-gallery.mjs

# --- security ----------------------------------------------------------------------------------------
secrets: ## gitleaks over the full git history
	gitleaks git --redact --no-banner .

audit: audit-backend audit-admin audit-mobile ## dependency audits (informational, like CI)

audit-backend:
	-cd $(BACKEND) && uv export --frozen --no-dev --no-hashes --no-emit-project > .audit-reqs.txt \
	  && uvx pip-audit -r .audit-reqs.txt --no-deps --disable-pip; rm -f .audit-reqs.txt

audit-admin:
	-cd $(ADMIN) && yarn audit --level high

audit-mobile:
	-cd $(MOBILE) && yarn audit --level high
