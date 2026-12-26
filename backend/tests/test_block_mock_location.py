"""With "block mock locations" on, a spoofed position is refused; off, it is recorded and flagged (test_attendance_flow)."""

from tests.helpers import SITE_LAT, SITE_LNG, event, make_employee, publish_daily_schedule, seed_org, signup_owner

BLOCKED = "MOCK_LOCATION_BLOCKED"


async def world(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    await publish_daily_schedule(admin, ids, [emp.id])
    assert (await admin.patch("/settings/attendance", {"block_mock_location": True})).status_code == 200
    return admin, ids, emp


async def records(admin) -> list[dict]:
    return (await admin.get("/attendance")).json()["items"]


async def test_a_mocked_check_in_is_refused_and_leaves_no_record(client, mailbox):
    admin, ids, emp = await world(client, mailbox)
    r = await emp.post("/attendance/check-in", event("mock-in-0001", site_id=ids["site_id"], is_mock_location=True))
    assert r.status_code == 422 and r.json()["code"] == BLOCKED, r.text
    assert await records(admin) == []
    assert (await emp.post("/attendance/check-in", event("mock-in-0002", site_id=ids["site_id"]))).status_code == 200


async def test_a_mocked_check_out_and_offline_events_are_refused(client, mailbox):
    admin, ids, emp = await world(client, mailbox)
    synced = await emp.post("/attendance/sync", {"events": [event("mock-sync-001", type="check_in", site_id=ids["site_id"], is_mock_location=True)]})
    assert synced.json()["results"][0]["error"]["code"] == BLOCKED, synced.text
    assert (await emp.post("/attendance/check-in", event("mock-in-0003", site_id=ids["site_id"]))).status_code == 200
    out = await emp.post("/attendance/check-out", event("mock-out-001", is_mock_location=True))
    assert out.status_code == 422 and out.json()["code"] == BLOCKED
    assert (await records(admin))[0]["check_out_at"] is None


async def test_a_proxy_check_from_a_mocked_manager_phone_is_refused(client, mailbox):
    admin, ids, emp = await world(client, mailbox)
    body = {"site_id": ids["site_id"], "employee_id": emp.id, "lat": SITE_LAT, "lng": SITE_LNG, "photo_key": "p.jpg", "client_event_id": "mock-proxy-01", "is_mock_location": True}
    r = await admin.post("/attendance/proxy/check-in", body)
    assert r.status_code == 422 and r.json()["code"] == BLOCKED, r.text
    assert await records(admin) == []
