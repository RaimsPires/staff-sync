import time

from slowapi import Limiter
from slowapi.util import get_remote_address

from staffsync.core.config import get_settings
from staffsync.core.errors import RateLimited
from staffsync.core.logging import get_logger
from staffsync.core.redis import get_redis


def _key(request):
    return get_remote_address(request)


limiter = Limiter(key_func=_key, storage_uri=get_settings().redis_url, enabled=get_settings().app_env != "test")


async def count_user_request(user_id: str) -> None:
    """One minute-window counter per signed-in user. If Redis cannot be reached the request goes through."""
    allowed = get_settings().user_rate_limit_per_minute
    if not allowed:
        return
    now = int(time.time())
    key = f"rl:user:{user_id}:{now // 60}"
    try:
        async with get_redis().pipeline() as pipe:
            used, _ = await pipe.incr(key).expire(key, 60).execute()
    except Exception as exc:  # noqa: BLE001 - a limiter outage must not take the API down
        get_logger("limits").warning("user_rate_limit_unavailable", error=str(exc))
        return
    if used > allowed:
        raise RateLimited(retry_after=60 - now % 60)
