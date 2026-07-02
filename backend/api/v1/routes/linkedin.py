"""LinkedIn OAuth + automation routes."""
from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_current_user
from backend.core.config import settings
from backend.db.dependencies import get_db
from backend.models.user import User
from backend.repositories.user import UserRepository

router = APIRouter(prefix="/linkedin", tags=["LinkedIn"])
_executor = ThreadPoolExecutor(max_workers=4)


# ── OAuth ─────────────────────────────────────────────────────────────────────

@router.get("/auth-url")
async def get_auth_url(current_user: User = Depends(get_current_user)) -> dict:
    if not settings.LINKEDIN_CLIENT_ID:
        raise HTTPException(status_code=503, detail="LinkedIn OAuth not configured — set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in .env")
    from backend.services.linkedin_oauth import get_auth_url
    return {"url": get_auth_url(state=str(current_user.id))}


@router.get("/callback")
async def oauth_callback(
    code: str,
    state: Optional[str] = None,
    error: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    if error:
        return RedirectResponse(f"{settings.FRONTEND_URL}/dashboard/profile?linkedin=error&msg={error}")

    # Find user by state (user id)
    user_repo = UserRepository(db)
    try:
        import uuid
        user = await user_repo.get(uuid.UUID(state))
    except Exception:
        return RedirectResponse(f"{settings.FRONTEND_URL}/dashboard/profile?linkedin=error&msg=invalid_state")

    from backend.services.linkedin_oauth import exchange_code, fetch_profile, token_expiry_dt
    try:
        token_data = exchange_code(code)
        access_token = token_data["access_token"]
        profile = fetch_profile(access_token)

        await user_repo.update(user, {
            "linkedin_access_token": access_token,
            "linkedin_token_expiry": token_expiry_dt(token_data.get("expires_in", 5184000)),
            "linkedin_li_name":     profile["name"],
            "linkedin_li_headline": profile["headline"],
            "linkedin_url":         profile.get("profile_url") or user.linkedin_url,
        })
    except Exception as e:
        return RedirectResponse(f"{settings.FRONTEND_URL}/dashboard/profile?linkedin=error&msg=token_failed")

    return RedirectResponse(f"{settings.FRONTEND_URL}/dashboard/profile?linkedin=connected")


@router.get("/status")
async def get_status(current_user: User = Depends(get_current_user)) -> dict:
    return {
        "oauth_connected":  bool(getattr(current_user, "linkedin_access_token", None)),
        "session_connected": bool(getattr(current_user, "linkedin_li_at", None)),
        "name":      getattr(current_user, "linkedin_li_name", None),
        "headline":  getattr(current_user, "linkedin_li_headline", None),
        "profile_url": getattr(current_user, "linkedin_url", None),
    }


@router.delete("/disconnect")
async def disconnect(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    await user_repo.update(user, {
        "linkedin_access_token": None,
        "linkedin_token_expiry": None,
        "linkedin_li_at":        None,
        "linkedin_li_name":      None,
        "linkedin_li_headline":  None,
    })
    return {"disconnected": True}


# ── li_at session cookie ──────────────────────────────────────────────────────

class CookiePayload(BaseModel):
    li_at: str


@router.post("/session")
async def save_session_cookie(
    payload: CookiePayload,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Store li_at cookie. LinkedIn anti-bot blocks headless validation, so we save
    directly and let the first people-search confirm validity."""
    if not payload.li_at.strip():
        raise HTTPException(status_code=400, detail="li_at cookie cannot be empty")

    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    await user_repo.update(user, {"linkedin_li_at": payload.li_at.strip()})
    return {"saved": True}


# ── Cookie test ──────────────────────────────────────────────────────────────

@router.get("/test-cookie")
async def test_cookie(current_user: User = Depends(get_current_user)) -> dict:
    """Fast requests-based cookie validity check — no browser needed."""
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="No li_at cookie saved")

    def _check(cookie: str) -> dict:
        from backend.services.linkedin_automation import validate_cookie
        valid = validate_cookie(cookie)
        return {"valid": valid, "message": "Cookie valid" if valid else "Cookie expired — re-copy li_at from LinkedIn browser DevTools"}

    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(_executor, _check, li_at)
    return result


# ── People search ─────────────────────────────────────────────────────────────

@router.get("/people")
async def search_people(
    company: str,
    keywords: str = "hr recruiter talent acquisition hiring",
    current_user: User = Depends(get_current_user),
) -> dict:
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected — add li_at cookie first")

    from backend.services.linkedin_automation import search_people as _search
    loop = asyncio.get_running_loop()
    people = await loop.run_in_executor(_executor, _search, li_at, company, keywords)
    return {"people": people, "total": len(people)}


# ── Message generation ────────────────────────────────────────────────────────

class MessageRequest(BaseModel):
    recipient_name: str
    company: str
    role: str = "software engineering"


@router.post("/message")
async def generate_message(
    req: MessageRequest,
    current_user: User = Depends(get_current_user),
) -> dict:
    sender_name     = getattr(current_user, "linkedin_li_name", None) or current_user.full_name or "there"
    sender_headline = getattr(current_user, "linkedin_li_headline", None) or current_user.headline or "professional"

    first_name = req.recipient_name.split()[0] if req.recipient_name else "there"

    from backend.services.linkedin_automation import generate_message as _gen
    msg = _gen(first_name, req.company, req.role, sender_name, sender_headline)
    return {"message": msg, "length": len(msg)}


# ── Send invite ───────────────────────────────────────────────────────────────

class InviteRequest(BaseModel):
    profile_url: str
    message: str
    recipient_name: str


@router.post("/invite")
async def send_invite(
    req: InviteRequest,
    current_user: User = Depends(get_current_user),
) -> dict:
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected")

    if len(req.message) > 300:
        raise HTTPException(status_code=400, detail=f"Message too long ({len(req.message)} chars). LinkedIn limit = 300 chars.")

    from backend.services.linkedin_automation import send_connection_request
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(
        _executor,
        send_connection_request,
        li_at,
        req.profile_url,
        req.message,
    )
    if not result["success"]:
        raise HTTPException(status_code=422, detail=result["error"])
    return {"sent": True}
