"""Gmail OAuth2 + email scanning via REST API (no google-auth package required)."""
import base64
import json
import urllib.parse
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from backend.core.config import settings


SCOPES = "https://www.googleapis.com/auth/gmail.readonly"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me"


def get_auth_url(state: str) -> str:
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return f"{AUTH_URL}?{urllib.parse.urlencode(params)}"


async def exchange_code(code: str) -> Dict[str, Any]:
    async with httpx.AsyncClient() as client:
        r = await client.post(TOKEN_URL, data={
            "code": code,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "grant_type": "authorization_code",
        })
        r.raise_for_status()
        return r.json()


async def refresh_access_token(refresh_token: str) -> Dict[str, Any]:
    async with httpx.AsyncClient() as client:
        r = await client.post(TOKEN_URL, data={
            "refresh_token": refresh_token,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "grant_type": "refresh_token",
        })
        r.raise_for_status()
        return r.json()


async def _ensure_token(user) -> Optional[str]:
    """Return a valid access token, refreshing if needed."""
    if not user.gmail_refresh_token:
        return None
    now = datetime.now(timezone.utc)
    expiry = user.gmail_token_expiry
    if expiry and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if not user.gmail_access_token or (expiry and now >= expiry):
        data = await refresh_access_token(user.gmail_refresh_token)
        return data.get("access_token")
    return user.gmail_access_token


async def scan_company_emails(user, company_name: str) -> List[Dict[str, Any]]:
    """Search Gmail for emails mentioning company_name. Returns list of thread dicts."""
    token = await _ensure_token(user)
    if not token:
        return []

    headers = {"Authorization": f"Bearer {token}"}
    query = f'"{company_name}"'

    async with httpx.AsyncClient(timeout=15) as client:
        # Search messages
        r = await client.get(
            f"{GMAIL_API}/messages",
            headers=headers,
            params={"q": query, "maxResults": 10},
        )
        if r.status_code != 200:
            return []

        messages = r.json().get("messages", [])
        threads: List[Dict[str, Any]] = []

        for msg in messages[:10]:
            msg_id = msg["id"]
            detail = await client.get(
                f"{GMAIL_API}/messages/{msg_id}",
                headers=headers,
                params={"format": "metadata", "metadataHeaders": ["Subject", "From", "Date"]},
            )
            if detail.status_code != 200:
                continue
            d = detail.json()
            headers_list = d.get("payload", {}).get("headers", [])
            hmap = {h["name"]: h["value"] for h in headers_list}
            threads.append({
                "id": msg_id,
                "subject": hmap.get("Subject", "(no subject)"),
                "from_": hmap.get("From", ""),
                "date": hmap.get("Date", ""),
                "snippet": d.get("snippet", ""),
                "gmail_url": f"https://mail.google.com/mail/u/0/#inbox/{msg_id}",
            })

        return threads
