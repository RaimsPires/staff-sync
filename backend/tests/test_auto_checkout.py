"""Auto check-out: a forgotten check-out is closed at the scheduled shift end, and a real one still wins."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlmodel import select

from staffsync.core.db import session_scope
from staffsync.modules.schedules.models import Shift
from staffsync.workers import tasks
from tests.helpers import TZ, event, make_employee, publish_daily_schedule, seed_org, signup_owner


async def checked_in(client, mailbox, *, auto=True):
    """An employee checked in on a 24 h shift; auto check-out (if on) is due 5 minutes after it ends."""
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    await publish_daily_schedule(admin, ids, [emp.id])
    r = await emp.post("/attendance/check-in", event("auto-in-0001", site_id=ids["site_id"]))
    assert r.status_code == 200, r.text
    rec = r.json()["record"]
    async with session_scope(bypass=True) as s:
        end = (await s.exec(select(Shift.ends_at).where(Shift.id == UUID(rec["shift_id"])))).one()
    if auto:
        at = (end + timedelta(minutes=5)).astimezone(TZ).strftime("%H:%M")
        assert (await admin.patch("/settings/attendance", {"auto_checkout_time": at})).status_code == 200
    return admin, emp, rec, end


async def run(job, now: datetime) -> int:
    async with session_scope(bypass=True) as s:
        return await job(s, now=now)


async def record_of(admin, rec) -> dict:
    return (await admin.get(f"/attendance/{rec['id']}")).json()


async def missing_alerts(admin, tab="missing_checkout") -> list[dict]:
    return (await admin.get(f"/alerts?tab={tab}")).json()["items"]


def at(value: str) -> datetime:
    return datetime.fromisoformat(value)


async def test_forgotten_checkout_is_closed_at_shift_end_and_raised_for_review(client, mailbox):
    admin, _, rec, end = await checked_in(client, mailbox)
    assert await run(tasks.auto_checkouts, end + timedelta(minutes=1)) == 0  # not yet the configured time
    assert await run(tasks.auto_checkouts, end + timedelta(minutes=10)) == 1
    assert await run(tasks.auto_checkouts, end + timedelta(minutes=20)) == 0  # once only

    d = await record_of(admin, rec)
    r = d["record"]
    assert at(r["check_out_at"]) == end
    assert r["base_status"] == rec["base_status"]
    assert r["worked_minutes"] == int((end - at(r["check_in_at"])).total_seconds() // 60)
    assert r["overtime_minutes"] is None and r["early_by_minutes"] is None
    assert d["history"][-1]["by_name"] == "StaffSync" and d["history"][-1]["auto_checkout"] is True
    assert len(await missing_alerts(admin)) == 1


async def test_a_record_already_marked_missing_is_closed_without_a_second_alert(client, mailbox):
    admin, _, rec, end = await checked_in(client, mailbox, auto=False)
    later = end + timedelta(hours=3)
    await run(tasks.missing_checkouts, later)  # reminder
    assert await run(tasks.missing_checkouts, later) == 1  # marked missing, alert raised
    at_time = (end + timedelta(minutes=5)).astimezone(TZ).strftime("%H:%M")
    await admin.patch("/settings/attendance", {"auto_checkout_time": at_time})

    assert await run(tasks.auto_checkouts, later) == 1
    r = (await record_of(admin, rec))["record"]
    assert r["base_status"] == rec["base_status"] and at(r["check_out_at"]) == end
    assert len(await missing_alerts(admin)) == 1


async def test_nothing_is_closed_when_the_setting_is_off_or_the_shift_is_old(client, mailbox):
    admin, _, rec, end = await checked_in(client, mailbox, auto=False)
    assert await run(tasks.auto_checkouts, end + timedelta(hours=1)) == 0
    await admin.patch("/settings/attendance", {"auto_checkout_time": end.astimezone(TZ).strftime("%H:%M")})
    assert await run(tasks.auto_checkouts, end + timedelta(days=3)) == 0  # turning it on never rewrites old history
    assert (await record_of(admin, rec))["record"]["check_out_at"] is None


async def test_the_employees_own_checkout_replaces_the_automatic_one(client, mailbox):
    admin, emp, rec, end = await checked_in(client, mailbox)
    await run(tasks.auto_checkouts, end + timedelta(minutes=10))

    left = datetime.now(UTC)  # recorded on the phone while offline, synced after the auto close
    r = await emp.post("/attendance/sync", {"events": [event("auto-out-001", at=left, type="check_out")]})
    assert r.json()["results"][0]["ok"] is True, r.text

    d = await record_of(admin, rec)
    assert abs(at(d["record"]["check_out_at"]) - left) < timedelta(seconds=1)
    assert d["record"]["early_by_minutes"] > 0
    assert not d["history"][-1].get("auto_checkout")
    assert await missing_alerts(admin) == []
    assert (await emp.post("/attendance/check-out", event("auto-out-002"))).status_code == 409  # replaced only once


async def test_a_record_a_manager_has_signed_off_is_not_replaced(client, mailbox):
    admin, emp, rec, end = await checked_in(client, mailbox)
    await run(tasks.auto_checkouts, end + timedelta(minutes=10))
    alert = (await missing_alerts(admin))[0]
    assert (await admin.post(f"/alerts/{alert['id']}/approve", {"reason": "Confirmed with them"})).status_code == 200
    await admin.patch(f"/attendance/{rec['id']}", {"check_out_at": end.isoformat(), "reason": "Checked"})

    r = await emp.post("/attendance/check-out", event("auto-out-003"))
    assert r.status_code == 409 and r.json()["code"] == "NO_OPEN_RECORD"


async def test_the_auto_checkout_time_must_be_a_clock_time(client, mailbox):
    admin = await signup_owner(client, mailbox)
    for bad in ("25:00", "9:5", "soon", 5):
        assert (await admin.patch("/settings/attendance", {"auto_checkout_time": bad})).status_code == 400, bad
    for good in ("23:59", None):
        assert (await admin.patch("/settings/attendance", {"auto_checkout_time": good})).status_code == 200, good
