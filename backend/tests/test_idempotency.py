"""Idempotency-Key: replay, body mismatch, concurrency, failure release, secrets never stored."""

import asyncio
import hashlib
import json

from staffsync.core.idempotency import LOCK_TTL
from staffsync.core.redis import get_redis
from staffsync.core.security import decode_access_token
from tests.helpers import signup_owner


def key(value: str) -> dict:
    return {"Idempotency-Key": value}


async def count_branches(admin) -> int:
    body = (await admin.get("/branches")).json()
    return len(body["items"] if isinstance(body, dict) else body)


async def test_same_key_replays_first_answer(client, mailbox):
    admin = await signup_owner(client, mailbox)
    a = await admin.post("/branches", {"name": "North", "code": "N1"}, headers=key("create-branch-1"))
    b = await admin.post("/branches", {"name": "North", "code": "N1"}, headers=key("create-branch-1"))
    assert a.status_code == b.status_code == 201
    assert a.json() == b.json() and b.headers["idempotent-replayed"] == "true" and "idempotent-replayed" not in a.headers
    assert await count_branches(admin) == 1


async def test_other_body_with_same_key_is_refused(client, mailbox):
    admin = await signup_owner(client, mailbox)
    assert (await admin.post("/branches", {"name": "North", "code": "N1"}, headers=key("create-branch-2"))).status_code == 201
    r = await admin.post("/branches", {"name": "South", "code": "S1"}, headers=key("create-branch-2"))
    assert r.status_code == 422 and r.json()["code"] == "IDEMPOTENCY_KEY_REUSED"
    assert await count_branches(admin) == 1


async def test_keys_are_per_user(client, mailbox):
    a = await signup_owner(client, mailbox, "a@example.com", "A Co")
    b = await signup_owner(client, mailbox, "b@example.com", "B Co")
    ra = await a.post("/branches", {"name": "North", "code": "N1"}, headers=key("shared-key-03"))
    rb = await b.post("/branches", {"name": "North", "code": "N1"}, headers=key("shared-key-03"))
    assert ra.status_code == rb.status_code == 201 and "idempotent-replayed" not in rb.headers
    assert ra.json()["id"] != rb.json()["id"]


async def test_failures_release_the_key(client, mailbox):
    admin = await signup_owner(client, mailbox)
    assert (await admin.post("/branches", {}, headers=key("retry-after-fix"))).status_code == 400
    ok = await admin.post("/branches", {"name": "Fixed", "code": "F1"}, headers=key("retry-after-fix"))  # not "reused": a failed attempt leaves nothing behind
    assert ok.status_code == 201 and "idempotent-replayed" not in ok.headers


async def test_invalid_key_and_missing_token(client, mailbox):
    admin = await signup_owner(client, mailbox)
    r = await admin.post("/branches", {"name": "N", "code": "N"}, headers=key("short"))
    assert r.status_code == 400 and r.json()["code"] == "IDEMPOTENCY_KEY_INVALID"
    anon = await client.post("/branches", json={"name": "N", "code": "N"}, headers=key("anon-key-00005"))
    assert anon.status_code == 401  # the normal auth error, not an idempotency one


async def test_request_still_running_gets_409(client, mailbox):
    admin = await signup_owner(client, mailbox)
    claims = decode_access_token(admin.headers["authorization"][7:])
    body = json.dumps({"name": "Slow", "code": "SL"})
    rkey = "idem:" + hashlib.sha256(f"{claims['sub']}:{claims['cid']}|POST|/branches|slow-key-0006".encode()).hexdigest()
    fingerprint = hashlib.sha256(b"?" + body.encode()).hexdigest()
    await get_redis().set(rkey, json.dumps({"fp": fingerprint, "state": "running"}), ex=LOCK_TTL)  # a first request that has not finished
    r = await client.post("/branches", content=body, headers={**admin.headers, **key("slow-key-0006"), "Content-Type": "application/json"})
    assert r.status_code == 409 and r.json()["code"] == "IDEMPOTENCY_IN_PROGRESS" and r.headers["retry-after"] == "1"


async def test_parallel_duplicates_create_one(client, mailbox):
    admin = await signup_owner(client, mailbox)
    rs = await asyncio.gather(*[admin.post("/branches", {"name": "Race", "code": "R1"}, headers=key("parallel-key-7")) for _ in range(4)])
    assert {r.status_code for r in rs} <= {201, 409}
    assert sum(r.status_code == 201 and "idempotent-replayed" not in r.headers for r in rs) == 1
    assert await count_branches(admin) == 1


async def test_secrets_are_never_stored(client, mailbox):
    admin = await signup_owner(client, mailbox)
    first = await admin.post("/settings/api-keys", {"name": "ci"}, headers=key("api-key-create-8"))
    assert first.status_code == 201, first.text
    again = await admin.post("/settings/api-keys", {"name": "ci"}, headers=key("api-key-create-8"))
    assert again.status_code == 409 and again.json()["code"] == "ALREADY_PROCESSED"
    redis = get_redis()
    stored = [await redis.get(k) async for k in redis.scan_iter("idem:*")]
    assert stored and all("body" not in json.loads(v) for v in stored)


async def test_french_message(client, mailbox):
    admin = await signup_owner(client, mailbox)
    r = await admin.post("/branches", {"name": "N", "code": "N"}, headers={**key("short"), "Accept-Language": "fr"})
    assert r.json()["detail"] == "La clé de la requête n’est pas valide."
