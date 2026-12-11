"""Staging/production must refuse to boot on development defaults (no database needed)."""
import pytest
from pydantic import ValidationError

from staffsync.core.config import Settings

GOOD = dict(
    jwt_secret="x" * 48,
    server_pepper="p" * 24,
    jwt_private_key_pem="-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    field_encryption_key="k" * 44,
    cors_origins=["https://app.example.com"],
    public_api_url="https://api.example.com",
)


def make(**over):
    return Settings(_env_file=None, **{"app_env": "prod", **GOOD, **over})


def test_dev_defaults_are_fine_in_dev():
    Settings(_env_file=None, app_env="dev")


def test_valid_prod_config_boots():
    assert make().is_prod


@pytest.mark.parametrize("env", ["prod", "staging"])
def test_defaults_rejected(env):
    with pytest.raises(ValidationError) as e:
        Settings(_env_file=None, app_env=env)
    msg = str(e.value)
    for needle in ("JWT_SECRET", "SERVER_PEPPER", "JWT_PRIVATE_KEY_PEM", "FIELD_ENCRYPTION_KEY", "CORS_ORIGINS", "PUBLIC_API_URL"):
        assert needle in msg


@pytest.mark.parametrize(
    "over,needle",
    [
        ({"jwt_secret": "short"}, "JWT_SECRET"),
        ({"jwt_secret": "change-me-generate-with-the-command-above"}, "JWT_SECRET"),
        ({"server_pepper": "dev-pepper"}, "SERVER_PEPPER"),
        ({"jwt_private_key_pem": None}, "JWT_PRIVATE_KEY_PEM"),
        ({"field_encryption_key": None}, "FIELD_ENCRYPTION_KEY"),
        ({"cors_origins": ["http://localhost:3000"]}, "CORS_ORIGINS"),
        ({"public_api_url": "http://api.example.com"}, "PUBLIC_API_URL"),
        ({"r2_access_key_id": "staffsync-dev"}, "R2_ACCESS_KEY_ID"),
        ({"r2_secret_access_key": "staffsync-dev-secret"}, "R2_SECRET_ACCESS_KEY"),
        ({"r2_endpoint_url": "http://localhost:8333"}, "R2_ENDPOINT_URL"),
        ({"r2_endpoint_url": "http://127.0.0.1:8333"}, "R2_ENDPOINT_URL"),
        ({"smtp_host": "localhost"}, "SMTP_HOST"),
        ({"smtp_host": "127.0.0.1"}, "SMTP_HOST"),
    ],
)
def test_each_unsafe_value_is_rejected(over, needle):
    with pytest.raises(ValidationError, match=needle):
        make(**over)


def test_real_storage_and_mail_hosts_are_accepted():
    s = make(
        r2_access_key_id="a" * 32,
        r2_secret_access_key="b" * 64,
        r2_endpoint_url="https://acct.r2.cloudflarestorage.com",
        smtp_host="smtp.resend.com",
    )
    assert s.smtp_host == "smtp.resend.com"
