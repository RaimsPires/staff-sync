"""Admin reminders: push to employees who are late or forgot to check out, and tell site managers about uncovered work."""

from uuid import UUID

from staffsync.core.db import session_scope
from staffsync.modules.alerts.models import Alert
from tests.helpers import make_employee, seed_org, signup_owner


async def test_a_reminder_reaches_the_employee_and_stays_in_scope(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    r = await admin.post("/attendance/remind", {"employee_ids": [emp.id], "kind": "missing_checkout"})
    assert r.status_code == 200 and r.json() == {"sent": 1}
    mine = (await emp.get("/me/notifications")).json()
    assert [n["type"] for n in mine] == ["shift_reminder"]
    assert (await admin.post("/attendance/remind", {"employee_ids": [emp.id], "kind": "nonsense"})).status_code == 400
    assert (await admin.post("/attendance/remind", {"employee_ids": ["00000000-0000-0000-0000-000000000000"], "kind": "arrival"})).status_code == 404
    assert any(a["action"] == "attendance.reminded" for a in (await admin.get("/audit-logs")).json()["items"])


async def test_notifying_about_an_uncovered_alert_tells_the_site_managers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    manager = await make_employee(admin, mailbox, ids, phone="+237670000002", name="Max Manager", no="E-2")
    user_id = (await manager.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [user_id]})).status_code == 200
    async with session_scope(bypass=True) as s:
        alert = Alert(company_id=UUID(admin.company_id), type="uncovered_intervention", site_id=UUID(ids["site_id"]), reasons=["no_one_assigned"], severity="high")
        s.add(alert)
        await s.flush()
        alert_id = str(alert.id)
    r = await admin.post(f"/alerts/{alert_id}/notify")
    assert r.status_code == 200 and r.json() == {"sent": 1}
    assert [n["type"] for n in (await manager.get("/me/notifications")).json()] == ["alert"]
