"""Seed the dev database with a demo company so admin and mobile have something real to show.

Runs the app in-process (like the tests do), so the OTP / verification codes can be read from the
console notifier. Re-running is safe: it stops if the demo owner already exists.

    uv run python scripts/seed_dev.py
"""

import asyncio
import re
from datetime import UTC, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from sqlmodel import select

from staffsync.core.adapters import get_notifier
from staffsync.core.db import session_scope
from staffsync.core.redis import get_redis
from staffsync.main import app
from staffsync.modules.schedules.models import Schedule, Shift

OWNER_EMAIL = "admin@admin.com"
OWNER_PASSWORD = "admin12345"  # 10+ characters, like every password in the app
EMPLOYEE_PASSWORD = OWNER_PASSWORD  # one password to remember for every demo account
TZ = ZoneInfo("Africa/Douala")
SITE_A = (9.7679, 4.0511)  # lng, lat (Bonanjo, Douala)
SITE_B = (9.7043, 4.0483)  # lng, lat (Akwa)

EMPLOYEES = [
    # name, no, phone, site key
    ("Joseph Ewane", "E-002", "+237695681690", "a"),
    ("Amina Nkodo", "E-001", "+2250712345678", "a"),
    ("Paul Mbella", "E-003", "+237670000003", "b"),
    ("Grace Tabi", "E-004", "+237670000004", "b"),
]
MANAGER = ("Karim Mbarga", "M-001", "+2250511223344", "a")
# Joseph has an e-mail address, so his sign-in codes go by e-mail (to Mailpit locally) and e2e tests can read them there.
# example.com never receives mail, so nothing reaches a real inbox if SMTP points elsewhere.
EMAILS = {"E-002": "joseph.ewane@example.com"}


async def add_shifts_already_over(schedule_id: UUID, employee_ids: list[str]) -> None:
    """The API never creates a shift that is over, so a seed run after 17:00 would leave nobody a shift today."""
    today = datetime.now(TZ).date()
    starts, ends = (datetime.combine(today, time(hour), TZ) for hour in (8, 17))
    async with session_scope(bypass=True) as s:
        sched = await s.get(Schedule, schedule_id)
        have = set((await s.exec(select(Shift.employee_id).where(Shift.schedule_id == schedule_id, Shift.starts_at == starts))).all())
        for emp in map(UUID, employee_ids):
            if emp not in have:
                s.add(Shift(company_id=sched.company_id, employee_id=emp, site_id=sched.site_id, schedule_id=sched.id, starts_at=starts, ends_at=ends, grace_min=sched.grace_min,
                            early_leave_tol_min=sched.early_leave_tol_min, break_min=sched.break_min, status="scheduled"))


def last_code(mailbox: list) -> str:
    for m in reversed(mailbox):
        found = re.search(r"\b(\d{6})\b", m.body)
        if found:
            return found.group(1)
    raise RuntimeError("no code was sent")


async def main() -> None:
    notifier = get_notifier()
    notifier.providers.clear()  # the demo people have made-up addresses: read their codes from memory, never send for real
    mailbox = notifier.console.sent
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://seed/api/v1") as c:
        r = await c.post("/auth/signup", json={"full_name": "Claire Vasseur", "email": OWNER_EMAIL, "password": OWNER_PASSWORD, "company_name": "Demo Logistics", "accept_terms": True})
        if r.status_code != 201:
            print(f"signup refused ({r.status_code}): {r.text}\nDemo owner probably exists already; run `make reset` to start over.")
            return
        v = await c.post("/auth/verify-email", json={"email": OWNER_EMAIL, "code": last_code(mailbox)})
        v.raise_for_status()
        h = {"authorization": f"Bearer {v.json()['access_token']}"}

        async def post(path, body=None):
            res = await c.post(path, headers=h, json=body)
            assert res.status_code < 300, f"POST {path} -> {res.status_code} {res.text}"
            return res.json() if res.content else None

        branch = await post("/branches", {"name": "Douala HQ", "code": "DLA"})
        sites = {}
        for key, name, code, (lng, lat) in (("a", "Bonanjo Tower", "BON", SITE_A), ("b", "Akwa Warehouse", "AKW", SITE_B)):
            geofence = {"type": "circle", "center": [lng, lat], "radius_m": 150}
            sites[key] = (await post("/sites", {"name": name, "code": code, "branch_id": branch["id"], "geofence": geofence, "timezone": "Africa/Douala", "address": f"{name}, Douala"}))["id"]

        for en, fr, days, doc in (("Annual leave", "Congé annuel", 24, False), ("Sick leave", "Congé maladie", 10, True), ("Unpaid leave", "Congé sans solde", 0, False)):
            await post("/leave/types", {"name_en": en, "name_fr": fr, "yearly_allowance": days, "requires_document": doc, "paid": days > 0})

        employees: dict[str, dict] = {}
        for name, no, phone, site in [*EMPLOYEES, MANAGER]:
            employees[no] = await post("/employees", {"full_name": name, "employee_no": no, "phone": phone, "email": EMAILS.get(no), "branch_id": branch["id"], "site_ids": [sites[site]], "has_smartphone": True, "send_invite": False})

        # Give every demo employee the fixed password, through the same two calls the phone makes: the first code
        # sign-in, then "create your password" (no device is registered here, the phone does that).
        for name, _no, phone, _site in [*EMPLOYEES, MANAGER]:
            mailbox.clear()
            r = await c.post("/auth/otp/request", json={"identifier": phone})
            assert r.status_code == 200, f"code for {name}: {r.status_code} {r.text}"
            v = await c.post("/auth/otp/verify", json={"identifier": phone, "code": last_code(mailbox)})
            assert v.status_code == 200, f"sign-in for {name}: {v.status_code} {v.text}"
            p = await c.post("/me/password/initial", headers={"authorization": f"Bearer {v.json()['tokens']['access_token']}"}, json={"new_password": EMPLOYEE_PASSWORD})
            assert p.status_code == 204, f"password for {name}: {p.status_code} {p.text}"
            # those code requests started the "wait a minute" timer and the daily count: clear them, the real first sign-in is still to come
            await get_redis().delete(f"otp:cool:{phone}", f"otp:day:{phone}:{datetime.now(UTC):%Y%m%d}")
        mgr = await c.get(f"/employees/{employees[MANAGER[1]]['id']}", headers=h)
        await c.put(f"/sites/{sites['a']}/managers", headers=h, json={"ids": [mgr.json()["user_id"]]})

        # One all-day schedule per site, from yesterday, so everybody has a shift today.
        yesterday = datetime.now(TZ).date() - timedelta(days=1)
        for key in ("a", "b"):
            ids = [e["id"] for e in employees.values() if e["site_ids"] == [sites[key]]]
            sched = await post("/schedules", {"type": "recurring", "site_id": sites[key], "title": "Day shift", "days_of_week": [0, 1, 2, 3, 4, 5, 6], "start_time": "08:00", "end_time": "17:00",
                                            "crosses_midnight": False, "grace_min": 10, "valid_from": yesterday.isoformat(), "employee_ids": ids})
            await post("/schedules/publish", {"schedule_ids": [sched["id"]], "notify": False, "confirm_conflicts": True})
            await add_shifts_already_over(UUID(sched["id"]), ids)

    print("\nSeeded demo company 'Demo Logistics'\n")
    print(f"  Admin (web)    {OWNER_EMAIL} / {OWNER_PASSWORD}")
    print(f"  Employees (mobile: phone + password {EMPLOYEE_PASSWORD}, then the 6-digit code from the API log):")
    for name, no, phone, site in [*EMPLOYEES, MANAGER]:
        print(f"    {name:<14} {phone}  {'(site manager)' if no == MANAGER[1] else ''}{f'(codes by e-mail to {EMAILS[no]}, see Mailpit)' if no in EMAILS else ''}")
    print("  Sites: Bonanjo Tower (9.7679, 4.0511), Akwa Warehouse (9.7043, 4.0483), 150 m circles")


if __name__ == "__main__":
    asyncio.run(main())
