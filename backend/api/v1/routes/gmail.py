"""Gmail OAuth2 routes and email sync endpoint."""
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_current_user
from backend.core.config import settings
from backend.db.dependencies import get_db
from backend.models.user import User
from backend.repositories.application import ApplicationRepository
from backend.schemas.application import ApplicationResponse
from backend.services import gmail as gmail_svc

router = APIRouter(prefix="/gmail", tags=["Gmail"])


class GmailStatusResponse(BaseModel):
    connected: bool
    gmail_last_sync: str | None = None


class SyncResult(BaseModel):
    synced: int
    emails_found: int


@router.get("/auth-url")
async def get_auth_url(current_user: User = Depends(get_current_user)):
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Gmail integration not configured")
    state = secrets.token_urlsafe(16)
    url = gmail_svc.get_auth_url(state)
    return {"url": url}


@router.get("/callback")
async def gmail_callback(
    code: str,
    state: str | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        token_data = await gmail_svc.exchange_code(code)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Token exchange failed: {e}")

    access_token = token_data.get("access_token")
    refresh_token = token_data.get("refresh_token")
    expires_in = token_data.get("expires_in", 3600)
    expiry = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

    current_user.gmail_access_token = access_token
    if refresh_token:
        current_user.gmail_refresh_token = refresh_token
    current_user.gmail_token_expiry = expiry

    db.add(current_user)
    await db.commit()

    return RedirectResponse(url=f"{settings.FRONTEND_URL}/dashboard/profile?gmail=connected")


@router.get("/status", response_model=GmailStatusResponse)
async def gmail_status(current_user: User = Depends(get_current_user)):
    return GmailStatusResponse(
        connected=bool(current_user.gmail_refresh_token),
        gmail_last_sync=current_user.gmail_last_sync.isoformat() if current_user.gmail_last_sync else None,
    )


@router.delete("/disconnect")
async def gmail_disconnect(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.gmail_access_token = None
    current_user.gmail_refresh_token = None
    current_user.gmail_token_expiry = None
    current_user.gmail_last_sync = None
    db.add(current_user)
    await db.commit()
    return {"status": "disconnected"}


@router.post("/sync", response_model=SyncResult)
async def gmail_sync(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.gmail_refresh_token:
        raise HTTPException(status_code=400, detail="Gmail not connected")

    app_repo = ApplicationRepository(db)
    apps = await app_repo.list_by_user(current_user.id)

    total_emails = 0
    synced = 0

    for app in apps:
        company = getattr(app.job, "company", None) if app.job else None
        if not company:
            continue

        try:
            threads = await gmail_svc.scan_company_emails(current_user, company)
        except Exception:
            continue

        if threads:
            app.email_threads = json.dumps(threads)
            db.add(app)
            total_emails += len(threads)
            synced += 1

    current_user.gmail_last_sync = datetime.now(timezone.utc)
    db.add(current_user)
    await db.commit()

    return SyncResult(synced=synced, emails_found=total_emails)
