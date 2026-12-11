"""Granting branch admins on branch creation honours the same guards as site managers; deleted holidays stop counting."""

from datetime import date, datetime, timedelta

from tests.helpers import TZ, make_employee, seed_org, signup_owner
from tests.test_site_members import dashboard_user, system_role_user


def _next_weekday() -> date:
    d = date.today() + timedelta(days=3)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def _branch_body(code: str, admin_ids: list[str]) -> dict:
    return {"name": f"Branch {code}", "code": code, "admin_user_ids": admin_ids}


async def test_branch_admin_grant_cannot_exceed_granter_permissions(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    h = await dashboard_user(client, admin, mailbox, "lead@example.com", ["branches.view", "branches.manage"])
    r = await client.post("/branches", headers=h, json=_branch_body("NO", [emp_uid]))
    assert r.status_code == 403, r.text
    assert r.json()["code"] == "PRIVILEGE_ESCALATION"
    assert (await client.post("/branches", headers=h, json=_branch_body("NO", []))).status_code == 201


async def test_branch_admin_grant_respects_has_other_role(client, mailbox):
    admin = await signup_owner(client, mailbox)
    await seed_org(admin)
    _, viewer_id = await system_role_user(client, admin, mailbox, "viewer@example.com", "viewer")
    r = await admin.post("/branches", _branch_body("NO", [viewer_id]))
    assert r.status_code == 409, r.text
    assert r.json()["code"] == "HAS_OTHER_ROLE"
    listed = (await admin.get("/branches")).json()
    assert "NO" not in [b["code"] for b in (listed["items"] if isinstance(listed, dict) else listed)]


async def test_soft_deleted_holiday_is_ignored_by_leave_schedules_and_mobile(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    lt = (await admin.post("/leave/types", {"name_en": "Annual", "name_fr": "Annuel", "yearly_allowance": 20})).json()["id"]
    day = _next_weekday()
    cal = (await admin.post("/holidays/calendars", {"name": "Public holidays"})).json()["id"]
    hol = await admin.post("/holidays", {"calendar_id": cal, "date": day.isoformat(), "name": "National day"})
    assert hol.status_code == 201, hol.text
    assert (await admin.patch(f"/branches/{ids['branch_id']}", {"holiday_calendar_id": cal})).status_code == 200
    q = {"from": day.isoformat(), "to": day.isoformat()}
    leave = {"leave_type_id": lt, "start_date": day.isoformat(), "end_date": day.isoformat()}
    assert (await emp.get("/me/holidays", params=q)).json() == [day.isoformat()]
    held = await emp.post("/me/leave/requests", leave)  # a holiday is no working day, so a one-day request has nothing to count
    assert held.status_code == 400 and held.json()["code"] == "NO_WORKING_DAYS", held.text
    body = {"type": "recurring", "site_id": ids["site_id"], "title": "Daily", "days_of_week": [0, 1, 2, 3, 4, 5, 6], "start_time": "08:00", "end_time": "17:00",
            "valid_from": date.today().isoformat(), "employee_ids": [emp.id]}
    sched = (await admin.post("/schedules", body)).json()
    blocked = await admin.post("/schedules/publish", {"schedule_ids": [sched["id"]], "notify": False})
    assert blocked.status_code == 409, blocked.text

    assert (await admin.delete(f"/holidays/{hol.json()['id']}")).status_code == 204
    assert (await emp.get("/me/holidays", params=q)).json() == []
    counted = await emp.post("/me/leave/requests/preview", leave)
    assert counted.status_code == 200 and counted.json()["days"] == 1, counted.text
    published = await admin.post("/schedules/publish", {"schedule_ids": [sched["id"]], "notify": False})
    assert published.status_code == 200, published.text
