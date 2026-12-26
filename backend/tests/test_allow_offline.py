"""A site that does not allow offline check-ins: the app refuses to queue, and an event that still arrives is flagged."""

from tests.helpers import event, make_employee, publish_daily_schedule, seed_org, signup_owner


async def test_an_offline_event_at_a_site_that_forbids_them_is_accepted_and_flagged(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    await publish_daily_schedule(admin, ids, [emp.id])
    assert (await emp.get("/me/shifts/today")).json()[0]["site"]["allow_offline"] is True
    r = await admin.patch(f"/sites/{ids['site_id']}", {"allow_offline": False})
    assert r.status_code == 200, r.text
    assert (await emp.get("/me/shifts/today")).json()[0]["site"]["allow_offline"] is False

    synced = await emp.post("/attendance/sync", {"events": [event("offline-no-0001", type="check_in", site_id=ids["site_id"])]})
    result = synced.json()["results"][0]
    assert result["ok"], synced.text
    assert "OFFLINE_NOT_ALLOWED" in [f["reason"] for f in result["result"]["flags"]]

    online = await emp.post("/attendance/check-out", event("online-out-001"))
    assert online.status_code == 200
