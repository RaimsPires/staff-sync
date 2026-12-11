"""Error reporting to Sentry (or GlitchTip, which speaks the same protocol). Off unless SENTRY_DSN is set."""

from staffsync.core.config import get_settings


def init_sentry(component: str) -> bool:
    """Start the Sentry SDK for this process (`api` or `worker`). Without a DSN nothing is imported or sent."""
    settings = get_settings()
    if not settings.sentry_dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.app_env,
        traces_sample_rate=0.1,
        send_default_pii=False,
    )
    sentry_sdk.set_tag("component", component)
    return True
