"""Cross-tenant IDOR sweep: an admin of company B calls every route that takes an id, using company A's real ids.

`test_security_matrix` checks roles with random ids; this checks tenant isolation with ids that really exist, so a
route that forgets the company filter (or RLS) shows up as a 2xx. Any 5xx is reported too: it should be a clean 404.
"""

import re
from datetime import UTC, date, datetime, timedelta

from staffsync.core.db import session_scope
from staffsync.workers import tasks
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
    now = datetime.now(UTC)
    span = {"from": (now - timedelta(days=2)).isoformat(), "to": (now + timedelta(days=7)).isoformat(), "employee_id": emp.id}
    shifts = await a.get("/shifts", params=span)
    if shifts.status_code == 200 and _ids(shifts.json()):
        real["shift_id"] = _ids(shifts.json())[0]

    # Created before the check-in so the check-in queues a delivery for it.
    hook = await a.post("/webhooks", {"url": "http://localhost:9/hook", "events": ["attendance.checked_in", "attendance.flagged"]})
    assert hook.status_code == 201, hook.text
    real["webhook_id"] = hook.json()["id"]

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

    fix_out = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    corr = await emp.post(f"/me/attendance/{real['record_id']}/corrections", {"kind": "forgot_checkout", "proposed_out": fix_out, "comment": "forgot"})
    assert corr.status_code == 201, corr.text
    real["correction_id"] = corr.json()["id"]

    cal = await a.post("/holidays/calendars", {"name": "Public holidays"})
    assert cal.status_code == 201, cal.text
    hol = await a.post("/holidays", {"calendar_id": cal.json()["id"], "date": (date.today() + timedelta(days=40)).isoformat(), "name": "Founders Day"})
    assert hol.status_code == 201, hol.text
    real["holiday_id"] = hol.json()["id"]

    emp_user = (await emp.get("/me")).json()["id"]
    conv = await a.post("/chat/conversations/direct", {"user_id": emp_user})
    assert conv.status_code in (200, 201), conv.text
    real["conversation_id"] = conv.json()["id"]
    msg = await a.post(f"/chat/conversations/{real['conversation_id']}/messages", {"body": "hello"})
    assert msg.status_code in (200, 201), msg.text
    real["message_id"] = msg.json()["id"]

    definition = {"type": "timesheet", "date_from": "2026-10-01", "date_to": "2026-10-31", "group_by": "site"}
    saved = await a.post("/reports/saved", {"name": "Weekly hours", "definition": definition})
    assert saved.status_code == 201, saved.text
    real["report_id"] = saved.json()["id"]
    export = await a.post("/reports/exports", {**definition, "format": "pdf"})
    assert export.status_code == 201, export.text
    real["export_id"] = export.json()["id"]

    csv = "full_name,employee_no,email,phone,branch_code,job_title,start_date,has_smartphone,site_codes\nAnn Lee,C-1,ann@example.com,,HQ,Cashier,2026-01-05,true,A\n"
    job = await a.client.post("/employees/import", headers=a.headers, files={"file": ("e.csv", csv, "text/csv")})
    assert job.status_code == 201, job.text
    real["job_id"] = job.json()["job_id"]

    async with session_scope(bypass=True) as s:  # turn the queued events into webhook deliveries
        await tasks.relay_outbox(s)

    bal = await a.get("/leave/balances", params={"year": day.year, "employee_id": emp.id})
    assert bal.status_code == 200, bal.text
    real["balance_id"] = str(bal.json()[0]["balances"][0]["balance_id"])

    key = await a.post("/settings/api-keys", {"name": "ci"})
    assert key.status_code == 201, key.text
    real["key_id"] = key.json()["id"]

    # Whatever else company A can list: alerts, users, balances, notifications, webhook deliveries...
    for param, who, path in (("alert_id", a, "/alerts"), ("user_id", a, "/users"), ("request_id", a, "/leave/requests"),
                             ("notification_id", a, "/me/notifications"),
                             ("notification_id", emp, "/me/notifications"), ("delivery_id", a, f"/webhooks/{real['webhook_id']}/deliveries")):
        r = await who.get(path)
        if r.status_code == 200 and _ids(r.json()):
            real.setdefault(param, _ids(r.json())[0])
    return real, a


async def test_company_b_cannot_reach_company_a_resources_by_id(client, mailbox):
    real, a = await _seed_company_a(client, mailbox)
    # The sweep is only meaningful if the main resources really exist.
    for must in ("employee_id", "site_id", "branch_id", "schedule_id", "shift_id", "record_id", "type_id", "alert_id", "user_id", "request_id",
                 "role_id", "webhook_id", "delivery_id", "correction_id", "holiday_id", "conversation_id", "message_id", "report_id",
                 "export_id", "job_id", "key_id", "balance_id", "notification_id"):
        assert must in real, (must, sorted(real))

    b = await signup_owner(client, mailbox, "b@example.com", "B Corp")
    swept, leaks, unseeded = 0, [], []
    for method, path in ALL:
        names = PARAM.findall(path)
        if not names or SKIP_PARAMS & set(names):
            continue
        if missing := [n for n in names if n not in real]:
            unseeded.append((path, missing))  # a new id kind: seed it in _seed_company_a
            continue
        url = PARAM.sub(lambda m: real[m.group(1)], path).removeprefix("/api/v1")
        r = await b.client.request(method, url, headers=b.headers, json={})
        swept += 1
        if r.status_code < 300 or r.status_code >= 500:
            leaks.append((method, path, r.status_code))
    assert not unseeded, unseeded
    assert swept >= 99, swept  # guards against the sweep silently covering less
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
