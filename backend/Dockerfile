# syntax=docker/dockerfile:1
# Build stage: resolve and install the locked dependencies into /app/.venv.
FROM python:3.13-slim-bookworm AS build
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
WORKDIR /app
COPY pyproject.toml uv.lock README.md ./
COPY src ./src
RUN uv sync --frozen --no-dev

# Runtime stage: no uv, no build tooling, unprivileged user.
FROM python:3.13-slim-bookworm AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends libmagic1 libpango-1.0-0 libpangoft2-1.0-0 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /app --shell /usr/sbin/nologin staffsync
WORKDIR /app
COPY --from=build --chown=staffsync:staffsync /app /app
COPY --chown=staffsync:staffsync alembic.ini ./
# FORWARDED_ALLOW_IPS: comma-separated addresses/CIDRs of the load balancer or reverse proxy in front of the API.
# Only those may set X-Forwarded-For; the client IP derived from it keys the rate limits, sessions and audit log.
# Leave the default when nothing sits in front; never use "*" unless the container is unreachable except through the proxy.
# ROLE picks what the container runs:  api (default) | worker (arq jobs and crons) | migrate (alembic upgrade head, then exit).
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 WEB_CONCURRENCY=4 FORWARDED_ALLOW_IPS=127.0.0.1 ROLE=api
USER staffsync
EXPOSE 8000
# api: the liveness endpoint answers 200. worker: arq's health-check key in Redis is fresh (refreshed every 60 s; with
# several worker replicas the key is shared, so this catches "no worker is alive", not one stuck replica). migrate: always healthy.
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD ["sh", "-c", "case \"$ROLE\" in worker) exec arq --check staffsync.workers.settings.WorkerSettings ;; migrate) exit 0 ;; *) exec python -c \"import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/live', timeout=4).status == 200 else 1)\" ;; esac"]

# Release order for each rollout: run ROLE=migrate once, then start/replace the api and worker containers.
CMD ["sh", "-c", "case \"$ROLE\" in worker) exec arq staffsync.workers.settings.WorkerSettings ;; migrate) exec alembic upgrade head ;; api) exec uvicorn staffsync.main:app --host 0.0.0.0 --port 8000 --workers ${WEB_CONCURRENCY} --proxy-headers --forwarded-allow-ips \"${FORWARDED_ALLOW_IPS}\" ;; *) echo \"unknown ROLE=$ROLE (api | worker | migrate)\" >&2; exit 64 ;; esac"]
