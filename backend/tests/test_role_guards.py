"""Revoking and changing the roles of dashboard users: employee-users stay listed once revoked, and site managers are not stranded."""

from tests.helpers import make_employee, seed_org, signup_owner
from tests.test_site_members import _roles_of, system_role_user


async def _users(admin) -> list[dict]:
    users = (await admin.get("/users")).json()
    return users["items"] if isinstance(users, dict) else users


async def _role(admin, key) -> dict:
    return next(r for r in (await admin.get("/roles")).json() if r["key"] == key)


async def _manager_ids(admin, site_id) -> list[str]:
    return [m["user_id"] for m in (await admin.get(f"/sites/{site_id}")).json()["managers"]]


async def _site_manager(admin, mailbox, ids) -> str:
    """An employee made manager of the seeded site -> their user id (they get the site-manager role)."""
    emp = await make_employee(admin, mailbox, ids)
    uid = (await emp.get("/me")).json()["id"]
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [uid]})
    assert r.status_code == 200, r.text
    return uid


async def test_revoke_employee_user_stays_listed_and_restores(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    e = await admin.post("/employees", {"full_name": "Eve Employee", "employee_no": "E-9", "email": "eve@example.com", "branch_id": ids["branch_id"], "site_ids": [ids["site_id"]], "send_invite": False})
    assert e.status_code == 201, e.text
    viewer = await _role(admin, "viewer")
    inv = await admin.post("/users/invite", {"email": "eve@example.com", "full_name": "Eve Employee", "role_id": viewer["id"], "scope_type": "company", "scope_ids": []})
    assert inv.status_code == 201, inv.text
    uid = inv.json()["user_id"]
    assert (await admin.post(f"/users/{uid}/revoke")).status_code == 204
    row = next((u for u in await _users(admin) if u["id"] == uid), None)
    assert row is not None
    assert row["status"] == "revoked"
    assert row["roles"] == []
    r = await admin.post(f"/users/{uid}/restore", {"role_id": viewer["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 204, r.text
    row = next(u for u in await _users(admin) if u["id"] == uid)
    assert row["status"] != "revoked"
    assert [x["role_id"] for x in row["roles"]] == [viewer["id"]]
    # the employee record is untouched
    assert (await admin.get(f"/employees/{e.json()['id']}")).json()["status"] != "deactivated"


async def test_plain_employee_stays_hidden_from_users(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    uid = (await emp.get("/me")).json()["id"]
    assert uid not in [u["id"] for u in await _users(admin)]


async def test_revoke_refused_while_managing_sites(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    uid = await _site_manager(admin, mailbox, ids)
    r = await admin.post(f"/users/{uid}/revoke")
    assert r.status_code == 409, r.text
    body = r.json()
    assert body["code"] == "MANAGES_SITES"
    assert [s["id"] for s in body["details"]["sites"]] == [ids["site_id"]]
    assert body["details"]["sites"][0]["name"] == "Site A"
    assert len(await _roles_of(admin, uid)) == 1
    assert await _manager_ids(admin, ids["site_id"]) == [uid]


async def test_change_role_refused_when_new_role_lacks_manager_powers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    uid = await _site_manager(admin, mailbox, ids)
    before = await _roles_of(admin, uid)
    weak = await admin.post("/roles", {"name": "Watcher", "permissions": ["attendance.view"]})
    assert weak.status_code == 201, weak.text
    r = await admin.patch(f"/users/{uid}/roles", {"role_id": weak.json()["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 409, r.text
    assert r.json()["code"] == "MANAGES_SITES"
    assert [s["id"] for s in r.json()["details"]["sites"]] == [ids["site_id"]]
    assert await _roles_of(admin, uid) == before
    assert await _manager_ids(admin, ids["site_id"]) == [uid]


async def test_change_role_kept_when_new_role_covers_manager_powers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    uid = await _site_manager(admin, mailbox, ids)
    ba = await _role(admin, "branch_admin")
    r = await admin.patch(f"/users/{uid}/roles", {"role_id": ba["id"], "scope_type": "branches", "scope_ids": [ids["branch_id"]]})
    assert r.status_code == 204, r.text
    assert [x["role_id"] for x in await _roles_of(admin, uid)] == [ba["id"]]
    assert await _manager_ids(admin, ids["site_id"]) == [uid]


async def test_change_role_kept_when_site_manager_in_new_roles(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    uid = await _site_manager(admin, mailbox, ids)
    sm = await _role(admin, "site_manager")
    r = await admin.patch(f"/users/{uid}/roles", {"role_id": sm["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 204, r.text
    assert await _manager_ids(admin, ids["site_id"]) == [uid]
    # the scope sent is ignored: a site manager's role reaches exactly the sites they manage
    roles = await _roles_of(admin, uid)
    assert [(x["role_id"], x["scope_type"], x["scope_ids"]) for x in roles] == [(sm["id"], "sites", [ids["site_id"]])]


async def test_restore_refused_once_access_was_given_back_as_manager(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    e = await admin.post("/employees", {"full_name": "Eve Employee", "employee_no": "E-9", "email": "eve@example.com", "branch_id": ids["branch_id"], "site_ids": [ids["site_id"]], "send_invite": False})
    assert e.status_code == 201, e.text
    viewer = await _role(admin, "viewer")
    inv = await admin.post("/users/invite", {"email": "eve@example.com", "full_name": "Eve Employee", "role_id": viewer["id"], "scope_type": "company", "scope_ids": []})
    uid = inv.json()["user_id"]
    assert (await admin.post(f"/users/{uid}/revoke")).status_code == 204
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [uid]})).status_code == 200
    r = await admin.post(f"/users/{uid}/restore", {"role_id": viewer["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 409, r.text
    assert r.json()["code"] == "ALREADY_MEMBER"
    rows = [u for u in await _users(admin) if u["id"] == uid]
    assert len(rows) == 1
    assert rows[0]["status"] != "revoked"
    sm = await _role(admin, "site_manager")
    assert [x["role_id"] for x in rows[0]["roles"]] == [sm["id"]]
    # the revoked marker was cleared when the role was granted: taking the site away does not list them as revoked again
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": []})).status_code == 200
    assert uid not in [u["id"] for u in await _users(admin)]


async def test_change_role_of_non_manager_is_unaffected(client, mailbox):
    admin = await signup_owner(client, mailbox)
    await seed_org(admin)
    _, uid = await system_role_user(client, admin, mailbox, "viewer@example.com", "viewer")
    weak = await admin.post("/roles", {"name": "Watcher", "permissions": ["attendance.view"]})
    r = await admin.patch(f"/users/{uid}/roles", {"role_id": weak.json()["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 204, r.text


async def test_gap_report_lists_managers_whose_role_lost_the_powers(client, mailbox, capsys):
    import importlib.util
    from pathlib import Path

    from staffsync.modules.users_roles.catalog import SITE_MANAGER
    from tests.test_site_members import dashboard_user

    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    await dashboard_user(client, admin, mailbox, "gap@example.com", [p.value for p in SITE_MANAGER])
    uid = next(u["id"] for u in await _users(admin) if u["email"] == "gap@example.com")
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [uid]})).status_code == 200
    path = Path(__file__).resolve().parents[1] / "scripts" / "report_site_manager_gaps.py"
    spec = importlib.util.spec_from_file_location("report_site_manager_gaps", path)
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    await script.main()
    assert "0 site-manager link(s)" in capsys.readouterr().out
    role_id = (await _roles_of(admin, uid))[0]["role_id"]
    assert (await admin.patch(f"/roles/{role_id}", {"permissions": ["attendance.view"]})).status_code == 200
    await script.main()
    out = capsys.readouterr().out
    assert "Site A\tgap@example.com\tRole gap" in out
    assert "1 site-manager link(s)" in out
