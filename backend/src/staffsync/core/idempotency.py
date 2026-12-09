"""`Idempotency-Key` support for POST/PATCH, as an ASGI middleware.

A client that retries after a lost response sends the same key again and gets the first answer back instead of
running the action twice (two employees, two leave requests, two chat messages...).

Per (user, company, method, path, key) the first request takes a short lock in Redis, runs, and a successful (2xx)
answer is kept for 24 hours. Then:
  - same key, same body, finished   -> the stored answer is replayed (header `Idempotent-Replayed: true`)
  - same key, other body            -> 422 IDEMPOTENCY_KEY_REUSED
  - same key while still running    -> 409 IDEMPOTENCY_IN_PROGRESS (the client retries a moment later)
Failures (anything not 2xx, or an exception) release the key, so the user can fix the input and try again.

Endpoints that return one-time secrets are protected without keeping the secret: the repeat gets 409 ALREADY_PROCESSED.
Sign-in flows and single-use tickets are left alone. Without the header, or without a valid access token, nothing changes.
"""

import base64
import hashlib
import json
import re

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from staffsync.core.errors import AppError, IdempotencyDone, IdempotencyInProgress, IdempotencyKeyInvalid, IdempotencyKeyReused
from staffsync.core.logging import get_logger
from staffsync.core.redis import get_redis
from staffsync.core.security import decode_access_token

log = get_logger("idempotency")

HEADER = "idempotency-key"
TTL = 24 * 3600
LOCK_TTL = 120
MAX_REQUEST = 1_000_000
MAX_RESPONSE = 256_000
KEY = re.compile(r"^[A-Za-z0-9_\-:.]{8,128}$")
# Never replayed: sign-in flows (tokens), single-use tickets, presigned upload links (they expire).
SKIP = re.compile(r"^/(auth/|ws/ticket|chat/ticket|uploads/)")
# Responses holding a secret shown once: the repeat is refused instead of replayed, so the secret is never stored.
SECRET = re.compile(r"^/(employees$|employees/[^/]+/badge$|users/invite$|settings/api-keys$|webhooks$|me/mfa/|sites/[^/]+/qr/rotate$)")


def _problem(scope: Scope, err: AppError, **headers: str) -> JSONResponse:
    rid = (scope.get("state") or {}).get("request_id")
    return JSONResponse(err.to_problem(rid), status_code=err.status, media_type="application/problem+json", headers=headers)


def _replayable(receive: Receive, chunks: list[Message]) -> Receive:
    """Hand the already-read body to the app first, then whatever is still on the wire."""
    queue = list(chunks)

    async def inner() -> Message:
        return queue.pop(0) if queue else await receive()

    return inner


class IdempotencyMiddleware:
    def __init__(self, app: ASGIApp, prefix: str):
        self.app, self.prefix = app, prefix

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in ("POST", "PATCH"):
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        raw_key = headers.get(HEADER)
        path = scope["path"]
        if raw_key is None or not path.startswith(self.prefix + "/"):
            return await self.app(scope, receive, send)
        route = path[len(self.prefix):]
        if SKIP.match(route) or headers.get("content-type", "").startswith("multipart/"):
            return await self.app(scope, receive, send)
        auth = headers.get("authorization", "")
        try:
            claims = decode_access_token(auth[7:].strip()) if auth.lower().startswith("bearer ") else None
        except Exception:  # noqa: BLE001 - bad token: the normal auth dependency answers 401
            claims = None
        if claims is None:
            return await self.app(scope, receive, send)
        if not KEY.match(raw_key):
            return await _problem(scope, IdempotencyKeyInvalid())(scope, receive, send)

        chunks: list[Message] = []
        body, size, more = b"", 0, True
        while more and size <= MAX_REQUEST:
            msg = await receive()
            chunks.append(msg)
            if msg["type"] != "http.request":  # client went away
                return await self.app(scope, _replayable(receive, chunks), send)
            body += msg.get("body", b"")
            size += len(msg.get("body", b""))
            more = msg.get("more_body", False)
        receive = _replayable(receive, chunks)
        if more:  # too big to fingerprint: run it unprotected rather than refuse it
            return await self.app(scope, receive, send)

        who = f"{claims['sub']}:{claims.get('cid') or '-'}"
        rkey = "idem:" + hashlib.sha256(f"{who}|{scope['method']}|{route}|{raw_key}".encode()).hexdigest()
        fingerprint = hashlib.sha256(scope["query_string"] + b"?" + body).hexdigest()
        redis = get_redis()
        try:
            claimed = await redis.set(rkey, json.dumps({"fp": fingerprint, "state": "running"}), nx=True, ex=LOCK_TTL)
            existing = None if claimed else await redis.get(rkey)
        except Exception as exc:  # noqa: BLE001 - Redis down: do the work without protection rather than fail the request
            log.warning("idempotency_unavailable", error=str(exc))
            return await self.app(scope, receive, send)

        if not claimed:
            rec = json.loads(existing) if existing else None
            if rec is None:  # expired between the two calls: let the client simply retry
                return await _problem(scope, IdempotencyInProgress(), **{"Retry-After": "1"})(scope, receive, send)
            if rec["fp"] != fingerprint:
                return await _problem(scope, IdempotencyKeyReused())(scope, receive, send)
            if rec["state"] == "running":
                return await _problem(scope, IdempotencyInProgress(), **{"Retry-After": "1"})(scope, receive, send)
            if rec.get("secret"):
                return await _problem(scope, IdempotencyDone())(scope, receive, send)
            out = [(k.encode("latin-1"), v.encode("latin-1")) for k, v in rec["headers"]] + [(b"idempotent-replayed", b"true")]
            await send({"type": "http.response.start", "status": rec["status"], "headers": out})
            return await send({"type": "http.response.body", "body": base64.b64decode(rec["body"])})

        await self._run(scope, receive, send, redis, rkey, fingerprint, secret=bool(SECRET.match(route)) and scope["method"] == "POST")

    async def _run(self, scope: Scope, receive: Receive, send: Send, redis, rkey: str, fingerprint: str, *, secret: bool) -> None:
        status, headers, parts, size = 0, [], [], 0
        settled = False

        async def release() -> None:
            nonlocal settled
            if not settled:
                settled = True
                try:
                    await redis.delete(rkey)
                except Exception:  # noqa: BLE001 - the lock expires on its own
                    pass

        async def keep() -> None:
            nonlocal settled
            settled = True
            rec = {"fp": fingerprint, "state": "done", "status": status, "secret": secret}
            if not secret:
                rec |= {"headers": headers, "body": base64.b64encode(b"".join(parts)).decode()}
            try:
                await redis.set(rkey, json.dumps(rec), ex=TTL)
            except Exception:  # noqa: BLE001
                log.warning("idempotency_store_failed")

        async def capture(msg: Message) -> None:
            nonlocal status, headers, size
            if msg["type"] == "http.response.start":
                status = msg["status"]
                headers = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in msg.get("headers", []) if k.lower() != b"set-cookie"]
                if not 200 <= status < 300:
                    await release()
            elif msg["type"] == "http.response.body" and not settled:
                chunk = msg.get("body", b"")
                size += len(chunk)
                if size > MAX_RESPONSE and not secret:
                    await release()
                else:
                    parts.append(chunk)
                    if not msg.get("more_body", False):
                        await keep()
            await send(msg)

        try:
            await self.app(scope, receive, capture)
        finally:
            await release()  # exception, disconnect or an answer that never finished: free the key for the retry
