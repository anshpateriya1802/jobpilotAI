"""Scraper admin routes — inspect and manage the adaptive strategy cache."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import APIRouter, Depends

from backend.api.v1.dependencies import get_current_user
from backend.models.user import User, UserRole

router = APIRouter(prefix="/scraper", tags=["Scraper"])
_executor = ThreadPoolExecutor(max_workers=2)


def _require_admin(current_user: User = Depends(get_current_user)) -> User:
    # Any authenticated user can view; keep simple for now
    return current_user


@router.get("/cache")
async def get_strategy_cache(current_user: User = Depends(_require_admin)) -> dict:
    """Return all cached domain → strategy mappings."""
    from backend.scraper.adaptive import get_cached_strategies
    return {"strategies": get_cached_strategies()}


@router.delete("/cache/{domain}")
async def clear_domain_cache(
    domain: str,
    current_user: User = Depends(_require_admin),
) -> dict:
    """Clear cached strategy for a domain so it re-probes on next scrape."""
    from backend.scraper.adaptive import _strategy_cache, _save_cache, _cache_lock
    import threading
    with _cache_lock:
        removed = _strategy_cache.pop(domain, None)
        _save_cache(_strategy_cache)
    return {"domain": domain, "cleared": removed is not None, "was": removed}


@router.post("/probe")
async def probe_url(
    url: str,
    current_user: User = Depends(_require_admin),
) -> dict:
    """Manually probe a URL and return detected strategy. Updates cache."""
    from backend.scraper.adaptive import probe_site_sync
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(_executor, probe_site_sync, url)
    return result
