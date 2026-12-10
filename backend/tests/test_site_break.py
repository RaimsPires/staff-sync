"""A site's default break is saved, read back, and kept within a sane range."""

from tests.helpers import seed_org, signup_owner


async def test_site_break_round_trips(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    r = await admin.patch(f"/sites/{ids['site_id']}", {"default_break_min": 45})
    assert r.status_code == 200, r.text
    got = await admin.get(f"/sites/{ids['site_id']}")
    assert got.status_code == 200, got.text
    assert got.json()["default_break_min"] == 45


async def test_site_break_defaults_to_null(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    got = await admin.get(f"/sites/{ids['site_id']}")
    assert got.status_code == 200, got.text
    assert got.json()["default_break_min"] is None


async def test_site_break_rejects_out_of_range(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    for bad in (481, -1):
        r = await admin.patch(f"/sites/{ids['site_id']}", {"default_break_min": bad})
        # This API answers request-schema errors with 400 VALIDATION (422 is for business rules).
        assert r.status_code == 400, r.text
        assert r.json()["code"] == "VALIDATION"
        assert r.json()["errors"][0]["loc"] == ["body", "default_break_min"]


async def test_site_break_set_on_create(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    s = await admin.post("/sites", {"name": "Site B", "code": "B", "branch_id": ids["branch_id"], "geofence": {"type": "circle", "center": [9.7679, 4.0511], "radius_m": 100}, "timezone": "Africa/Douala", "default_break_min": 40})
    assert s.status_code == 201, s.text
    got = await admin.get(f"/sites/{s.json()['id']}")
    assert got.status_code == 200, got.text
    assert got.json()["default_break_min"] == 40


async def test_site_break_cleared_with_null(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    r = await admin.patch(f"/sites/{ids['site_id']}", {"default_break_min": 45})
    assert r.status_code == 200, r.text
    r = await admin.patch(f"/sites/{ids['site_id']}", {"default_break_min": None})
    assert r.status_code == 200, r.text
    got = await admin.get(f"/sites/{ids['site_id']}")
    assert got.status_code == 200, got.text
    assert got.json()["default_break_min"] is None
