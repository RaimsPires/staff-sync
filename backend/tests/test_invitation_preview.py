"""What the public invitation link says about the role it grants."""

import re

from tests.helpers import signup_owner


async def test_preview_names_the_role_and_its_system_key(client, mailbox):
    admin = await signup_owner(client, mailbox)
    roles = {r["key"]: r for r in (await admin.get("/roles")).json() if r.get("key")}
    custom = await admin.post("/roles", {"name": "Auditors", "permissions": ["attendance.view"]})
    assert custom.status_code == 201, custom.text
    for role_id, key in ((roles["viewer"]["id"], "viewer"), (custom.json()["id"], None)):
        mailbox.clear()
        email = f"{key or 'custom'}@example.com"
        inv = await admin.post("/users/invite", {"email": email, "full_name": "Pat Person", "role_id": role_id, "scope_type": "company", "scope_ids": []})
        assert inv.status_code == 201, inv.text
        token = re.search(r"/invite/([A-Za-z0-9_-]+)", mailbox[-1].body).group(1)
        preview = (await client.get(f"/invitations/{token}")).json()
        assert preview["role_key"] == key
