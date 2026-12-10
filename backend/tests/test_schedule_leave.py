from datetime import date, datetime, timedelta

from tests.helpers import TZ, make_employee, seed_org, signup_owner


async def _leave_type(admin) -> str:
    r = await admin.post("/leave/types", {"name_en": "Annual", "name_fr": "Annuel", "yearly_allowance": 20})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _weekdays_ahead(n: int, start_in_days: int = 2) -> list[date]:
    """The next n weekdays starting a couple of days out (leave on a weekend has no working days and is refused)."""
    out, d = [], date.today() + timedelta(days=start_in_days)
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


async def _live_shift_status_by_day(admin, schedule_id: str) -> dict[str, str]:
    now = datetime.now(TZ)
    shifts = (await admin.get("/shifts", params={"from": now.isoformat(), "to": (now + timedelta(days=10)).isoformat()})).json()
    return {datetime.fromisoformat(s["starts_at"]).astimezone(TZ).date().isoformat(): s["status"] for s in shifts if s["schedule_id"] == schedule_id and s["status"] != "cancelled"}


async def test_updating_a_published_schedule_keeps_approved_leave(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    lt = await _leave_type(admin)
    body = {"type": "recurring", "site_id": ids["site_id"], "title": "Daily", "days_of_week": [0, 1, 2, 3, 4, 5, 6], "start_time": "08:00", "end_time": "17:00",
            "valid_from": date.today().isoformat(), "employee_ids": [emp.id]}
    sched = (await admin.post("/schedules", body)).json()
    assert (await admin.post("/schedules/publish", {"schedule_ids": [sched["id"]], "notify": False})).status_code == 200

    d1, d2 = _weekdays_ahead(2)
    reqs = []
    for d in (d1, d2):
        r = await emp.post("/me/leave/requests", {"leave_type_id": lt, "start_date": d.isoformat(), "end_date": d.isoformat()})
        assert r.status_code == 201, r.text
        assert (await admin.post(f"/leave/requests/{r.json()['id']}/approve", {})).status_code == 200
        reqs.append(r.json()["id"])
    leave_days = {d1.isoformat(), d2.isoformat()}

    # a new start time means regenerate cancels the old shifts and creates new ones
    p = await admin.patch(f"/schedules/{sched['id']}", {"start_time": "09:00"})
    assert p.status_code == 200, p.text
    by_day = await _live_shift_status_by_day(admin, sched["id"])
    assert leave_days <= set(by_day)
    assert {d: st for d, st in by_day.items() if d in leave_days} == dict.fromkeys(leave_days, "on_leave")
    assert all(st == "scheduled" for d, st in by_day.items() if d not in leave_days)

    # revoking the leave afterwards gives those regenerated shifts back to the schedule
    c = await admin.post(f"/leave/requests/{reqs[0]}/cancel", {"comment": "needed after all"})
    assert c.status_code == 200 and c.json()["status"] == "cancelled", c.text
    by_day = await _live_shift_status_by_day(admin, sched["id"])
    assert by_day[d1.isoformat()] == "scheduled" and by_day[d2.isoformat()] == "on_leave"

    # a later regeneration must not put the revoked day back on leave
    assert (await admin.patch(f"/schedules/{sched['id']}", {"start_time": "08:30"})).status_code == 200
    by_day = await _live_shift_status_by_day(admin, sched["id"])
    assert by_day[d1.isoformat()] == "scheduled" and by_day[d2.isoformat()] == "on_leave"


async def test_publish_gate_reports_leave_and_holiday(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    lt = await _leave_type(admin)
    leave_day, holiday = _weekdays_ahead(2)

    r = await emp.post("/me/leave/requests", {"leave_type_id": lt, "start_date": leave_day.isoformat(), "end_date": leave_day.isoformat()})
    assert r.status_code == 201, r.text
    assert (await admin.post(f"/leave/requests/{r.json()['id']}/approve", {})).status_code == 200

    cal = await admin.post("/holidays/calendars", {"name": "Public holidays"})
    assert cal.status_code == 201, cal.text
    assert (await admin.post("/holidays", {"calendar_id": cal.json()["id"], "date": holiday.isoformat(), "name": "National day"})).status_code == 201
    assert (await admin.patch(f"/branches/{ids['branch_id']}", {"holiday_calendar_id": cal.json()["id"]})).status_code == 200

    body = {"type": "recurring", "site_id": ids["site_id"], "title": "Daily", "days_of_week": [0, 1, 2, 3, 4, 5, 6], "start_time": "08:00", "end_time": "17:00",
            "valid_from": date.today().isoformat(), "employee_ids": [emp.id]}
    sched = (await admin.post("/schedules", body)).json()
    blocked = await admin.post("/schedules/publish", {"schedule_ids": [sched["id"]], "notify": False})
    assert blocked.status_code == 409 and blocked.json()["code"] == "SCHEDULE_CONFLICTS", blocked.text
    conflicts = blocked.json()["conflicts"]
    day_of = lambda c: datetime.fromisoformat(c["starts_at"]).astimezone(TZ).date()  # noqa: E731
    assert any(c["code"] == "ON_LEAVE" and day_of(c) == leave_day for c in conflicts)
    assert any(c["code"] == "HOLIDAY" and day_of(c) == holiday for c in conflicts)
