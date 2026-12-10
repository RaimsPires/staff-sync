"""Cross-tenant IDOR sweep: an admin of company B calls every route that takes an id, using company A's real ids.

`test_security_matrix` checks roles with random ids; this checks tenant isolation with ids that really exist, so a
route that forgets the company filter (or RLS) shows up as a 2xx. Any 5xx is reported too: it should be a clean 404.
"""

import re
from datetime import date, timedelta

from tests.helpers import event, make_employee, publish_daily_schedule, seed_org, signup_owner
from tests.test_security_matrix import ALL

PARAM = re.compile(r"\{([^}]+)\}")
# Not tenant-scoped ids: public tokens, the SSO provider name, and B's own session list.
SKIP_PARAMS = {"token", "provider", "session_id"}


def _ids(payload) -> list[str]:
    items = payload if isinstance(payload, list) else payload.get("items", []) if isinstance(payload, dict) else []
    return [str(i["id"]) for i in items if isinstance(i, dict) and "id" in i]


async def _seed_company_a(client, mailbox) -> tuple[dict[str, str], object]:
    a = await signup_owner(client, mailbox, "a@example.com", "A Corp")
    ids = await seed_org(a)
    emp = await make_employee(a, mailbox, ids)
    real: dict[str, str] = {"site_id": ids["site_id"], "branch_id": ids["branch_id"], "employee_id": emp.id}

    real["schedule_id"] = await publish_daily_schedule(a, ids, [emp.id])
    shifts = await a.get("/shifts", params={"employee_id": emp.id})
    if shifts.status_code == 200 and _ids(shifts.json()):
        real["shift_id"] = _ids(shifts.json())[0]

    checked = await emp.post("/attendance/check-in", event("evt-iso-0001", site_id=ids["site_id"], lat=4.0511 + 0.004))  # outside: also raises an alert
    assert checked.status_code == 200, checked.text
    real["record_id"] = checked.json()["record"]["id"]

    lt = await a.post("/leave/types", {"name_en": "Annual", "name_fr": "Annuel", "yearly_allowance": 20})
    assert lt.status_code == 201, lt.text
    real["type_id"] = lt.json()["id"]
    day = date.today() + timedelta(days=2)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    req = await emp.post("/me/leave/requests", {"leave_type_id": real["type_id"], "start_date": day.isoformat(), "end_date": day.isoformat()})
    assert req.status_code == 201, req.text
    real["request_id"] = req.json()["id"]

    role = await a.post("/roles", {"name": "Auditor", "permissions": []})
    if role.status_code == 201:
        real["role_id"] = role.json()["id"]

    # Whatever else company A can list: alerts, users, leave requests, holidays, webhooks...
    for param, path in (("alert_id", "/alerts"), ("user_id", "/users"), ("request_id", "/leave/requests"), ("holiday_id", "/holidays"),
                        ("webhook_id", "/webhooks"), ("correction_id", "/corrections"), ("conversation_id", "/chat/conversations")):
        r = await a.get(path)
        if r.status_code == 200 and _ids(r.json()):
            real.setdefault(param, _ids(r.json())[0])
    return real, a


async def test_company_b_cannot_reach_company_a_resources_by_id(client, mailbox):
    real, a = await _seed_company_a(client, mailbox)
    # The sweep is only meaningful if the main resources really exist.
    for must in ("employee_id", "site_id", "branch_id", "schedule_id", "record_id", "type_id", "alert_id", "user_id", "request_id"):
        assert must in real, (must, sorted(real))

    b = await signup_owner(client, mailbox, "b@example.com", "B Corp")
    swept, leaks = 0, []
    for method, path in ALL:
        names = PARAM.findall(path)
        if not names or SKIP_PARAMS & set(names) or not any(n in real for n in names):
            continue
        url = PARAM.sub(lambda m: real.get(m.group(1), "00000000-0000-0000-0000-000000000000"), path).removeprefix("/api/v1")
        r = await b.client.request(method, url, headers=b.headers, json={})
        swept += 1
        if r.status_code < 300 or r.status_code >= 500:
            leaks.append((method, path, r.status_code))
    assert swept > 70, swept  # guards against the sweep silently covering nothing
    assert not leaks, leaks

    # And company A's data is untouched by B's attempts (including the DELETE/PATCH ones).
    assert (await a.get(f"/employees/{real['employee_id']}")).status_code == 200
    site = await a.get(f"/sites/{real['site_id']}")
    assert site.status_code == 200 and site.json()["name"] == "Site A"


async def test_employee_cannot_read_a_colleagues_records(client, mailbox):
    a = await signup_owner(client, mailbox)
    ids = await seed_org(a)
    emma = await make_employee(a, mailbox, ids)
    omar = await make_employee(a, mailbox, ids, phone="+237670000002", name="Omar Other", no="E-2")
    await publish_daily_schedule(a, ids, [emma.id, omar.id])
    r = await emma.post("/attendance/check-in", event("evt-iso-0002", site_id=ids["site_id"]))
    assert r.status_code == 200, r.text
    record_id = r.json()["record"]["id"]

    assert (await emma.get(f"/me/attendance/{record_id}")).status_code == 200
    assert (await omar.get(f"/me/attendance/{record_id}")).status_code == 404
    assert (await omar.post(f"/me/attendance/{record_id}/comment", {"comment": "not mine"})).status_code in (403, 404)
    assert (await omar.get(f"/employees/{emma.id}")).status_code in (403, 404)
