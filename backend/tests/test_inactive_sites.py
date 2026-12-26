"""A deactivated site stays in `GET /sites`, marked inactive, so the dashboard can still show and reactivate it."""

from tests.helpers import seed_org, signup_owner


async def test_a_deactivated_site_is_still_listed_and_marked(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    r = await admin.post(f"/sites/{ids['site_id']}/deactivate", {})
    assert r.status_code == 200, r.text
    listed = (await admin.get("/sites")).json()
    rows = listed["items"] if isinstance(listed, dict) else listed
    assert [(s["id"], s["status"]) for s in rows] == [(ids["site_id"], "inactive")]
