"""Settings → Notifications decides who hears about an event, and on which channels."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

from staffsync.core.db import session_scope
from staffsync.modules.notifications.service import push_in_app
from staffsync.workers import tasks
from tests.helpers import make_employee, publish_daily_schedule, seed_org, signup_owner


async def world(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    await publish_daily_schedule(admin, ids, [emp.id])
    return admin, ids, emp


async def rule(admin, event: str, roles: list[str], channels: list[str]) -> None:
    r = await admin.patch("/settings/notifications", {event: {"roles": roles, "channels": channels}})
    assert r.status_code == 200, r.text


async def no_show() -> None:
    async with session_scope(bypass=True) as s:
        assert await tasks.detect_absences(s, now=datetime.now(UTC) + timedelta(hours=2)) == 1


async def deliver() -> None:
    async with session_scope(bypass=True) as s:
        await tasks.push_notifications(s)
    await asyncio.sleep(0.05)


async def seen(who, kind: str) -> list[dict]:
    return [n for n in (await who.get("/me/notifications")).json() if n["type"] == kind]


async def test_an_owner_hears_about_a_no_show_by_default(client, mailbox):
    admin, _, _ = await world(client, mailbox)
    await no_show()
    assert len(await seen(admin, "no_show")) == 1


async def test_an_unticked_role_hears_nothing(client, mailbox):
    admin, _, _ = await world(client, mailbox)
    await rule(admin, "no_show", ["site_manager"], ["in_app", "push", "email"])
    mailbox.clear()
    await no_show()
    await deliver()
    assert await seen(admin, "no_show") == []
    assert mailbox == []


async def test_email_only_sends_an_email_and_keeps_the_list_empty(client, mailbox):
    admin, _, _ = await world(client, mailbox)
    await rule(admin, "no_show", ["owner"], ["email"])
    mailbox.clear()
    await no_show()
    await deliver()
    assert await seen(admin, "no_show") == []
    assert [(m.channel, m.to, m.subject) for m in mailbox] == [("email", admin.email, "No-show")]


async def test_without_the_email_channel_no_email_goes_out(client, mailbox):
    admin, _, _ = await world(client, mailbox)
    await rule(admin, "no_show", ["owner"], ["in_app"])
    mailbox.clear()
    await no_show()
    await deliver()
    assert len(await seen(admin, "no_show")) == 1
    assert mailbox == []


async def test_the_employee_hears_the_leave_decision_only_while_ticked(client, mailbox):
    admin, _, emp = await world(client, mailbox)
    made = await admin.post("/leave/types", {"name_en": "Annual", "name_fr": "Annuel", "yearly_allowance": 20})
    assert made.status_code == 201, made.text
    for n, roles in enumerate((["employee"], [])):
        await rule(admin, "leave_decision", roles, ["in_app"])
        day = (datetime.now(UTC) + timedelta(days=30 + 7 * n)).date()
        day += timedelta(days=(7 - day.weekday()) % 7)
        req = await emp.post("/me/leave/requests", {"leave_type_id": made.json()["id"], "start_date": day.isoformat(), "end_date": day.isoformat()})
        assert req.status_code == 201, req.text
        assert (await admin.post(f"/leave/requests/{req.json()['id']}/approve", {})).status_code == 200
        assert len(await seen(emp, "leave_decision")) == 1  # the second approval adds nothing


async def test_a_missing_check_out_reaches_the_ticked_roles(client, mailbox):
    admin, ids, emp = await world(client, mailbox)
    from tests.helpers import event

    assert (await emp.post("/attendance/check-in", event("notif-in-001", site_id=ids["site_id"]))).status_code == 200
    later = datetime.now(UTC) + timedelta(days=2)
    async with session_scope(bypass=True) as s:
        await tasks.missing_checkouts(s, now=later)  # first pass: reminds the employee
    async with session_scope(bypass=True) as s:
        assert await tasks.missing_checkouts(s, now=later) == 1
    assert [n["body"] for n in await seen(admin, "missing_checkout")] == ["Emma Employee"]


async def test_someone_with_only_a_custom_role_still_hears_by_permission(client, mailbox):
    admin, _, _ = await world(client, mailbox)
    from staffsync.modules.auth.models import User
    from staffsync.modules.notifications.models import Notification
    from staffsync.modules.users_roles.models import Role, RolePermission, UserRole

    cid = UUID(admin.company_id)
    async with session_scope(bypass=True) as s:
        user, role = User(full_name="Carla Custom", email="carla@example.com"), Role(company_id=cid, name="Watcher")
        s.add(user)
        s.add(role)
        await s.flush()
        s.add(RolePermission(role_id=role.id, permission="alerts.view"))
        s.add(UserRole(company_id=cid, user_id=user.id, role_id=role.id))
        uid = user.id
    await no_show()
    from sqlmodel import select

    async with session_scope(bypass=True) as s:
        assert len((await s.exec(select(Notification).where(Notification.user_id == uid, Notification.type == "no_show"))).all()) == 1


async def test_a_push_arrives_in_the_recipients_language(client, mailbox, monkeypatch):
    _, _, emp = await world(client, mailbox)
    assert (await emp.client.put("/devices/me/push-token", headers={**emp.headers, "X-Device-Id": emp.device}, json={"push_token": "ExponentPushToken[emma]"})).status_code == 204
    assert (await emp.patch("/me", {"locale": "fr"})).status_code == 200
    me = (await emp.get("/me")).json()
    async with session_scope(bypass=True) as s:
        await tasks.push_notifications(s)  # anything already waiting is not under test
    await asyncio.sleep(0.05)
    sent: list[tuple[str, str | None]] = []

    async def fake_notify(channel, to, body, *, subject=None, **data):
        if channel == "push":
            sent.append((subject, body))

    monkeypatch.setattr("staffsync.core.adapters.notify", fake_notify)
    async with session_scope(bypass=True) as s:
        push_in_app(s, UUID(me["company_id"]), UUID(me["id"]), "schedule_change", "Your schedule changed", "Day shift")
        push_in_app(s, UUID(me["company_id"]), UUID(me["id"]), "schedule_change", "Your shift was cancelled")
    await deliver()
    assert sorted(sent) == [("Votre créneau a été annulé", ""), ("Votre planning a changé", "Day shift")]
