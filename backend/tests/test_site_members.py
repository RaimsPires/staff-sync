"""Who may replace a site's staff and manager lists, and what a scoped caller leaves alone."""

import re
from uuid import uuid4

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


async def test_put_managers_needs_site_manager_powers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    h = await dashboard_user(client, admin, mailbox, "sites@example.com", ["sites.view", "sites.manage", "employees.view"])
    r = await client.put(f"/sites/{ids['site_id']}/managers", headers=h, json={"ids": []})
    assert r.status_code == 403, r.text
    assert r.json()["code"] == "PRIVILEGE_ESCALATION"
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


async def system_role_user(client, admin, mailbox, email, key, scope_type="company", scope_ids=()) -> tuple[dict, str]:
    """Invite a dashboard user holding the system role `key`, accept, log in -> (auth headers, user id)."""
    role = next(r for r in (await admin.get("/roles")).json() if r["key"] == key)
    mailbox.clear()
    inv = await admin.post("/users/invite", {"email": email, "full_name": "Sam System", "role_id": role["id"], "scope_type": scope_type, "scope_ids": list(scope_ids)})
    assert inv.status_code == 201, inv.text
    token = re.search(r"/invite/([A-Za-z0-9_-]+)", mailbox[-1].body).group(1)
    password = "Sam-secure-pass-1"
    assert (await client.post(f"/invitations/{token}/accept", json={"password": password, "full_name": "Sam System"})).status_code == 200
    login = await client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    return {"authorization": f"Bearer {login.json()['tokens']['access_token']}"}, inv.json()["user_id"]


async def _roles_of(admin, user_id) -> list[dict]:
    users = (await admin.get("/users")).json()
    users = users["items"] if isinstance(users, dict) else users
    return next(u for u in users if u["id"] == user_id)["roles"]


async def test_branch_admin_can_set_site_managers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    h, _ = await system_role_user(client, admin, mailbox, "ba@example.com", "branch_admin", "branches", [ids["branch_id"]])
    r = await client.put(f"/sites/{ids['site_id']}/managers", headers=h, json={"ids": [emp_uid]})
    assert r.status_code == 200, r.text
    assert [m["user_id"] for m in r.json()["managers"]] == [emp_uid]
    roles = (await emp.get("/me")).json()["roles"]
    assert "Site manager" in roles


async def test_branch_admin_keeps_an_owner_manager_when_saving_unchanged(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    h, _ = await system_role_user(client, admin, mailbox, "ba@example.com", "branch_admin", "branches", [ids["branch_id"]])
    r = await client.put(f"/sites/{ids['site_id']}/managers", headers=h, json={"ids": [owner_id]})
    assert r.status_code == 200, r.text
    r = await client.put(f"/sites/{ids['site_id']}/managers", headers=h, json={"ids": [owner_id, emp_uid]})
    assert r.status_code == 200, r.text
    assert sorted(m["user_id"] for m in r.json()["managers"]) == sorted([owner_id, emp_uid])


async def test_manager_must_belong_to_company(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [str(uuid4())]})
    assert r.status_code == 400, r.text
    assert r.json()["code"] == "VALIDATION"


async def test_user_of_another_company_cannot_be_manager(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    other = await signup_owner(client, mailbox, email="other@example.com", company="Other")
    other_id = (await other.get("/me")).json()["id"]
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [other_id]})
    assert r.status_code == 400, r.text
    assert r.json()["code"] == "VALIDATION"
    assert (await admin.get(f"/sites/{ids['site_id']}")).json()["managers"] == []


async def test_viewer_cannot_be_made_site_manager(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    _, viewer_id = await system_role_user(client, admin, mailbox, "viewer@example.com", "viewer")
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [viewer_id]})
    assert r.status_code == 409, r.text
    assert r.json()["code"] == "HAS_OTHER_ROLE"
    assert (await admin.get(f"/sites/{ids['site_id']}")).json()["managers"] == []
    assert len(await _roles_of(admin, viewer_id)) == 1


async def test_owner_link_added_without_extra_role(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})
    assert r.status_code == 200, r.text
    assert [m["user_id"] for m in r.json()["managers"]] == [owner_id]
    assert len(await _roles_of(admin, owner_id)) == 1


async def test_branch_admin_link_added_without_extra_role(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    _, ba_id = await system_role_user(client, admin, mailbox, "ba@example.com", "branch_admin", "branches", [ids["branch_id"]])
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [ba_id]})
    assert r.status_code == 200, r.text
    assert [m["user_id"] for m in r.json()["managers"]] == [ba_id]
    assert len(await _roles_of(admin, ba_id)) == 1


async def test_create_site_with_managers_is_guarded(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]
    h = await dashboard_user(client, admin, mailbox, "sites@example.com", ["sites.view", "sites.manage", "employees.view"])
    body = {"name": "Site B", "code": "B", "branch_id": ids["branch_id"], "geofence": {"type": "circle", "center": [9.77, 4.05], "radius_m": 100},
            "timezone": "Africa/Douala", "manager_ids": [owner_id]}
    r = await client.post("/sites", headers=h, json=body)
    assert r.status_code == 403, r.text
    assert r.json()["code"] == "PRIVILEGE_ESCALATION"
    body["manager_ids"] = []
    r = await client.post("/sites", headers=h, json=body)
    assert r.status_code == 201, r.text


SITE_MANAGER_PERMS = ["attendance.view", "attendance.proxy_checkin", "alerts.view", "employees.view", "sites.view", "schedules.view", "leave.view", "leave.recommend"]


async def _branch_b_with_site(admin) -> tuple[str, str]:
    b = await admin.post("/branches", {"name": "North", "code": "NO"})
    assert b.status_code == 201, b.text
    s = await admin.post("/sites", {"name": "Site N", "code": "N", "branch_id": b.json()["id"], "geofence": {"type": "circle", "center": [9.78, 4.06], "radius_m": 100}, "timezone": "Africa/Douala"})
    assert s.status_code == 201, s.text
    return b.json()["id"], s.json()["id"]


async def test_linking_someone_with_wider_powers_onto_a_new_site_needs_those_powers(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)  # branch A
    branch_b, site_n = await _branch_b_with_site(admin)
    _, ba_id = await system_role_user(client, admin, mailbox, "ba@example.com", "branch_admin", "branches", [ids["branch_id"]])
    h = await dashboard_user(client, admin, mailbox, "lead@example.com", ["sites.manage", *SITE_MANAGER_PERMS], scope_type="branches", scope_ids=[branch_b])
    r = await client.put(f"/sites/{site_n}/managers", headers=h, json={"ids": [ba_id]})
    assert r.status_code == 403, r.text
    assert r.json()["code"] == "PRIVILEGE_ESCALATION"
    assert (await admin.get(f"/sites/{site_n}")).json()["managers"] == []
    assert len(await _roles_of(admin, ba_id)) == 1


async def test_owner_links_a_branch_admin_onto_another_branchs_site(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    _, site_n = await _branch_b_with_site(admin)
    _, ba_id = await system_role_user(client, admin, mailbox, "ba@example.com", "branch_admin", "branches", [ids["branch_id"]])
    r = await admin.put(f"/sites/{site_n}/managers", {"ids": [ba_id]})
    assert r.status_code == 200, r.text
    assert [m["user_id"] for m in r.json()["managers"]] == [ba_id]
    assert len(await _roles_of(admin, ba_id)) == 1


async def test_deactivated_employee_cannot_be_manager(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    assert (await admin.post(f"/employees/{emp.id}/deactivate")).status_code == 200
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [emp_uid]})
    assert r.status_code == 400, r.text
    assert r.json()["code"] == "VALIDATION"
    assert (await admin.get(f"/sites/{ids['site_id']}")).json()["managers"] == []


async def test_refused_add_keeps_the_removed_manager(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [emp_uid]})).status_code == 200
    _, viewer_id = await system_role_user(client, admin, mailbox, "viewer@example.com", "viewer")
    r = await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [viewer_id]})
    assert r.status_code == 409, r.text
    assert r.json()["code"] == "HAS_OTHER_ROLE"
    assert [m["user_id"] for m in (await admin.get(f"/sites/{ids['site_id']}")).json()["managers"]] == [emp_uid]
    assert "Site manager" in (await emp.get("/me")).json()["roles"]


async def test_company_scoped_site_manager_role_is_left_alone(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    emp = await make_employee(admin, mailbox, ids)
    emp_uid = (await emp.get("/me")).json()["id"]
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [emp_uid]})).status_code == 200
    sm = next(r for r in (await admin.get("/roles")).json() if r["key"] == "site_manager")
    r = await admin.patch(f"/users/{emp_uid}/roles", {"role_id": sm["id"], "scope_type": "company", "scope_ids": []})
    assert r.status_code == 204, r.text
    _, site_n = await _branch_b_with_site(admin)
    assert (await admin.put(f"/sites/{site_n}/managers", {"ids": [emp_uid]})).status_code == 200
    assert [(x["scope_type"], x["scope_ids"]) for x in await _roles_of(admin, emp_uid)] == [("company", [])]
    assert (await admin.put(f"/sites/{site_n}/managers", {"ids": []})).status_code == 200
    assert [(x["scope_type"], x["scope_ids"]) for x in await _roles_of(admin, emp_uid)] == [("company", [])]


async def test_unchanged_managers_save_is_not_audited(client, mailbox):
    admin = await signup_owner(client, mailbox)
    ids = await seed_org(admin)
    owner_id = (await admin.get("/me")).json()["id"]

    async def audits() -> int:
        return len((await admin.get("/audit-logs?action=site.managers_changed")).json()["items"])

    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    assert await audits() == 1
    assert (await admin.put(f"/sites/{ids['site_id']}/managers", {"ids": [owner_id]})).status_code == 200
    assert await audits() == 1
