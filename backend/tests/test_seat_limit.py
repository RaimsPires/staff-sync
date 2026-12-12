from sqlalchemy import update

from staffsync.core.db import session_scope
from staffsync.modules.companies.models import Company
from tests.helpers import seed_org, signup_owner


def _body(ids, n):
    return {"full_name": f"Person {n}", "employee_no": f"S-{n}", "phone": f"+2376700{n:05d}", "branch_id": ids["branch_id"], "site_ids": [ids["site_id"]], "has_smartphone": False, "send_invite": False}


async def test_a_new_company_has_an_effectively_unlimited_seat_limit_and_takes_an_11th_employee(client, mailbox):
    admin = await signup_owner(client, mailbox)
    assert (await admin.get("/billing")).json()["seat_limit"] == 10000
    ids = await seed_org(admin)
    for n in range(11):
        r = await admin.post("/employees", _body(ids, n))
        assert r.status_code == 201, r.text


async def test_a_company_with_a_low_seat_limit_is_still_refused_at_the_limit(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    async with session_scope(bypass=True) as s:
        await s.exec(update(Company).values(seat_limit=2))  # type: ignore[arg-type]
    for n in range(2):
        assert (await admin.post("/employees", _body(ids, n))).status_code == 201
    r = await admin.post("/employees", _body(ids, 2))
    assert r.status_code == 422 or r.status_code == 409 or r.status_code >= 400
    assert r.json()["code"] == "PLAN_LIMIT"
