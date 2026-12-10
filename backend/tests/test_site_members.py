"""Who may replace a site's staff and manager lists, and what a scoped caller leaves alone."""

import re

from tests.helpers import make_employee, seed_org, signup_owner


async def dashboard_user(client, admin, mailbox, email, perms, scope_type="company", scope_ids=()) -> dict:
    """Invite a dashboard user holding a custom role with `perms`, accept, log in -> auth headers."""
    role = await admin.post("/roles", {"name": f"Role {email.split('@')[0]}", "permissions": perms})
    assert role.status_code == 201, role.text
    mailbox.clear()
    inv = await admin.post("/users/invite", {"email": email, "full_name": "Dana Dashboard", "role_id": role.json()["id"], "scope_type": scope_type, "scope_ids": list(scope_ids)})
    assert inv.status_code == 201, inv.text
    token = re.search(r"/invite/([A-Za-z0-9_-]+)", mailbox[-1].body).group(1)
    password = "Dana-secure-pass-1"
    assert (await client.post(f"/invitations/{token}/accept", json={"password": password, "full_name": "Dana Dashboard"})).status_code == 200
    login = await client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    return {"authorization": f"Bearer {login.json()['tokens']['access_token']}"}


async def _site_ids_of(admin, emp_id) -> list[str]:
    r = await admin.get(f"/employees/{emp_id}")
    assert r.status_code == 200, r.text
    return r.json()["site_ids"]


async def test_put_employees_needs_employees_view(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids, smartphone=False)
    h = await dashboard_user(client, admin, mailbox, "sites@example.com", ["sites.view", "sites.manage"])
    r = await client.put(f"/sites/{ids['site_id']}/employees", headers=h, json={"ids": []})
    assert r.status_code == 403, r.text
    assert (await admin.get(f"/sites/{ids['site_id']}")).json()["employees_count"] == 1
    assert await _site_ids_of(admin, emp.id) == [ids["site_id"]]


async def test_put_managers_needs_users_manage(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    h = await dashboard_user(client, admin, mailbox, "sites@example.com", ["sites.view", "sites.manage", "employees.view"])
    r = await client.put(f"/sites/{ids['site_id']}/managers", headers=h, json={"ids": []})
    assert r.status_code == 403, r.text
    managers = (await admin.get(f"/sites/{ids['site_id']}")).json()["managers"]
    assert [m["user_id"] for m in managers] == [owner_id]


async def test_owner_can_still_replace_both_lists(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids, smartphone=False)
    owner_id = (await admin.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    r = await admin.put(f"/sites/{ids['site_id']}/employees", {"ids": []})
    assert r.status_code == 200, r.text
    assert r.json()["employees_count"] == 0
    assert await _site_ids_of(admin, emp.id) == []
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": []})
    assert r.status_code == 200, r.text
    assert r.json()["managers"] == []


async def test_scoped_caller_keeps_out_of_scope_site_links(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)  # branch A (HQ) with site S
    b = await admin.post("/branches", {"name": "North", "code": "NO"})
    assert b.status_code == 201, b.text
    branch_b = b.json()["id"]
    x = await make_employee(admin, mailbox, ids, smartphone=False, no="E-X", name="Xavier X", phone="+237670000011")
    y = await make_employee(admin, mailbox, {"branch_id": branch_b, "site_id": ids["site_id"]}, smartphone=False, no="E-Y", name="Yvonne Y", phone="+237670000012")
    z = await make_employee(admin, mailbox, ids, smartphone=False, no="E-Z", name="Zoe Z", phone="+237670000013")  # branch A, in scope
    h = await dashboard_user(client, admin, mailbox, "scoped@example.com", ["sites.view", "sites.manage", "employees.view"], scope_type="branches", scope_ids=[ids["branch_id"]])
    r = await client.put(f"/sites/{ids['site_id']}/employees", headers=h, json={"ids": [x.id]})
    assert r.status_code == 200, r.text
    assert await _site_ids_of(admin, x.id) == [ids["site_id"]]
    assert await _site_ids_of(admin, z.id) == []  # in scope and left out of the list: unlinked
    assert await _site_ids_of(admin, y.id) == [ids["site_id"]]  # other branch: kept


async def test_site_scoped_caller_manages_the_full_list_of_their_site(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    b = await admin.post("/branches", {"name": "North", "code": "NO"})
    assert b.status_code == 201, b.text
    x = await make_employee(admin, mailbox, ids, smartphone=False, no="E-X", name="Xavier X", phone="+237670000011")
    y = await make_employee(admin, mailbox, {"branch_id": b.json()["id"], "site_id": ids["site_id"]}, smartphone=False, no="E-Y", name="Yvonne Y", phone="+237670000012")
    h = await dashboard_user(client, admin, mailbox, "sitemgr@example.com", ["sites.view", "sites.manage", "employees.view"], scope_type="sites", scope_ids=[ids["site_id"]])
    r = await client.put(f"/sites/{ids['site_id']}/employees", headers=h, json={"ids": [x.id]})
    assert r.status_code == 200, r.text
    assert await _site_ids_of(admin, x.id) == [ids["site_id"]]
    assert await _site_ids_of(admin, y.id) == []
