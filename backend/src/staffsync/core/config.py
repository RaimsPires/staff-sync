from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_JWT_SECRET = "dev-only-secret-change-me-dev-only-secret"
_DEV_PEPPER = "dev-pepper"
# Fixed keys of the local SeaweedFS in docker-compose.yml: never valid outside development.
_DEV_S3_KEY = "staffsync-dev"
_DEV_S3_SECRET = "staffsync-dev-secret"
_LOCAL_HOSTS = ("localhost", "127.0.0.1", "0.0.0.0", "::1", "host.docker.internal")


def _is_local_host(value: str | None) -> bool:
    """True when a host name or URL names this machine (a dev-only service such as Mailpit or SeaweedFS)."""
    if not value:
        return False
    host = urlsplit(value).hostname if "://" in value else value.strip().strip("[]")
    return (host or "").lower() in _LOCAL_HOSTS


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["dev", "test", "staging", "prod"] = "dev"
    api_prefix: str = "/api/v1"

    database_url: str = "postgresql+asyncpg://staffsync_app:staffsync_app@localhost:5433/staffsync"
    migration_database_url: str = "postgresql+asyncpg://staffsync:staffsync@localhost:5433/staffsync"
    redis_url: str = "redis://localhost:6380/0"

    # Tokens. In dev an Ed25519 key is derived from jwt_secret; set jwt_private_key_pem in production.
    jwt_secret: str = _DEV_JWT_SECRET
    jwt_private_key_pem: str | None = None
    jwt_key_id: str = "k1"
    access_ttl_min: int = 15
    refresh_ttl_days_mobile: int = 30
    refresh_ttl_days_web: int = 7
    server_pepper: str = _DEV_PEPPER
    field_encryption_key: str | None = None

    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    # Browser cookies (refresh token, CSRF, trusted device). "strict" needs the dashboard and the API on the same site;
    # use "lax" or "none" (HTTPS only) when they live on different sites, and COOKIE_DOMAIN to share them between sub-domains.
    cookie_samesite: Literal["strict", "lax", "none"] = "strict"
    cookie_domain: str | None = None
    app_version_min: str | None = None

    otp_ttl_s: int = 300
    otp_max_attempts: int = 5
    otp_resend_s: int = 60
    otp_daily_cap: int = 10

    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    stripe_prices: dict[str, str] = Field(default_factory=dict)  # e.g. {"starter_month": "price_..."}
    billing_grace_days: int = 7
    user_rate_limit_per_minute: int = 300  # per signed-in user; 0 = off

    # Public address of this API, as the phone and the browser reach it. Used in links the API hands out
    # (local upload/download URLs, the SSO callback). Defaults to the dev server.
    public_api_url: str = "http://localhost:8000"
    dashboard_url: str = "http://localhost:3000"
    sentry_dsn: str | None = None

    # Object storage on Cloudflare R2 (S3-compatible). With r2_bucket set, files go to R2; otherwise they are kept on
    # local disk under local_storage_dir (development only). The endpoint is built from the account id unless overridden.
    r2_bucket: str | None = None
    r2_account_id: str | None = None
    r2_access_key_id: str | None = None
    r2_secret_access_key: str | None = None
    r2_endpoint_url: str | None = None
    r2_jurisdiction: Literal["", "eu", "fedramp"] = ""  # buckets created with a data-location guarantee use a different host
    local_storage_dir: str = "./.storage"

    # E-mail over SMTP. Leave smtp_host empty to only log e-mails to the console.
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str = "no-reply@staffsync.app"
    smtp_from_name: str = "StaffSync"
    smtp_starttls: bool = True  # port 587
    smtp_ssl: bool = False  # implicit TLS, port 465

    # SMS. sms_provider: console | twilio | africastalking
    sms_provider: Literal["console", "twilio", "africastalking"] = "console"
    twilio_account_sid: str | None = None
    twilio_auth_token: str | None = None
    twilio_from: str | None = None  # a number or alphanumeric sender
    twilio_messaging_service_sid: str | None = None  # used instead of twilio_from when set
    africastalking_username: str | None = None  # "sandbox" for the sandbox
    africastalking_api_key: str | None = None
    africastalking_sender_id: str | None = None

    # Push notifications go through Expo's push service (it talks to APNs and FCM for the app).
    expo_push_enabled: bool = False
    expo_access_token: str | None = None  # only if enhanced push security is on in your Expo project

    # Single sign-on for the dashboard (leave the client ids empty to switch a provider off).
    google_client_id: str | None = None
    google_client_secret: str | None = None
    microsoft_client_id: str | None = None
    microsoft_client_secret: str | None = None
    microsoft_tenant: str = "common"  # a tenant id, "organizations" or "common"

    # App attestation. Verdicts only add a flag; they never block a check-in on their own.
    play_integrity_package_name: str | None = None  # e.g. app.staffsync.mobile
    google_service_account_file: str | None = None  # service account JSON with the Play Integrity API enabled
    apple_app_id: str | None = None  # "<TEAM_ID>.<bundle id>", for App Attest

    @model_validator(mode="after")
    def _refuse_unsafe_deployment(self) -> "Settings":
        """Staging and production must not boot on development defaults."""
        if self.app_env not in ("staging", "prod"):
            return self
        problems: list[str] = []
        if self.jwt_secret == _DEV_JWT_SECRET or len(self.jwt_secret) < 32 or "change-me" in self.jwt_secret:
            problems.append("JWT_SECRET must be set to a random value of at least 32 characters")
        if self.server_pepper == _DEV_PEPPER or len(self.server_pepper) < 16 or "change-me" in self.server_pepper:
            problems.append("SERVER_PEPPER must be set to a random value of at least 16 characters")
        if not self.jwt_private_key_pem:
            problems.append("JWT_PRIVATE_KEY_PEM must be set (the dev key derived from JWT_SECRET is not allowed)")
        if not self.field_encryption_key:
            problems.append("FIELD_ENCRYPTION_KEY must be set (it must not be derived from JWT_SECRET)")
        if any("localhost" in o or "127.0.0.1" in o for o in self.cors_origins):
            problems.append("CORS_ORIGINS must list the real dashboard origin(s), not localhost")
        if not self.public_api_url.startswith("https://"):
            problems.append("PUBLIC_API_URL must be an https:// URL")
        if self.r2_access_key_id == _DEV_S3_KEY or self.r2_secret_access_key == _DEV_S3_SECRET:
            problems.append("R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY must be real R2 keys, not the local SeaweedFS dev keys")
        if _is_local_host(self.r2_endpoint_url):
            problems.append("R2_ENDPOINT_URL must not point at localhost (leave it empty to use R2)")
        if _is_local_host(self.smtp_host):
            problems.append("SMTP_HOST must be a real mail server, not localhost (Mailpit is for development)")
        if problems:
            raise ValueError(f"Unsafe {self.app_env} configuration: " + "; ".join(problems))
        return self

    @property
    def is_prod(self) -> bool:
        return self.app_env == "prod"


@lru_cache
def get_settings() -> Settings:
    return Settings()
