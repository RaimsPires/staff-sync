"""Every signed-in request counts against its user's per-minute allowance (sign-in routes keep their own limits)."""

import pytest

from staffsync.core.config import get_settings
from tests.helpers import signup_owner


@pytest.fixture
def settings_override(monkeypatch):
    return lambda **values: [monkeypatch.setattr(get_settings(), k, v) for k, v in values.items()]


async def test_a_user_over_the_allowance_gets_429_and_others_do_not(client, mailbox, settings_override):
    admin = await signup_owner(client, mailbox)
    other = await signup_owner(client, mailbox, email="second@example.com", company="Other")
    settings_override(user_rate_limit_per_minute=3)
    for _ in range(3):
        assert (await admin.get("/me")).status_code == 200
    r = await admin.get("/me")
    assert r.status_code == 429 and r.json()["code"] == "RATE_LIMITED", r.text
    assert 0 < int(r.headers["Retry-After"]) <= 60
    assert (await other.get("/me")).status_code == 200


async def test_zero_turns_the_limit_off(client, mailbox, settings_override):
    admin = await signup_owner(client, mailbox)
    settings_override(user_rate_limit_per_minute=0)
    for _ in range(20):
        assert (await admin.get("/me")).status_code == 200
