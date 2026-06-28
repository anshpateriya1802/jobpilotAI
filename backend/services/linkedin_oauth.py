"""LinkedIn OAuth 2.0 — profile fetch only (invitations via Playwright automation)."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx

from backend.core.config import settings

logger = logging.getLogger(__name__)

_AUTH_URL   = "https://www.linkedin.com/oauth/v2/authorization"
_TOKEN_URL  = "https://www.linkedin.com/oauth/v2/accessToken"
_PROFILE_URL = "https://api.linkedin.com/v2/me"
_EMAIL_URL   = "https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))"

_SCOPES = ["r_liteprofile", "r_emailaddress"]


def get_auth_url(state: str = "linkedin_oauth") -> str:
    params = {
        "response_type": "code",
        "client_id": settings.LINKEDIN_CLIENT_ID,
        "redirect_uri": settings.LINKEDIN_REDIRECT_URI,
        "state": state,
        "scope": " ".join(_SCOPES),
    }
    return f"{_AUTH_URL}?{urlencode(params)}"


def exchange_code(code: str) -> dict:
    """Exchange auth code → {access_token, expires_in, ...}"""
    resp = httpx.post(
        _TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": settings.LINKEDIN_REDIRECT_URI,
            "client_id": settings.LINKEDIN_CLIENT_ID,
            "client_secret": settings.LINKEDIN_CLIENT_SECRET,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=15,
    )
    resp.raise_for_status()
    return resp.json()


def fetch_profile(access_token: str) -> dict:
    """Return {name, headline, profile_url} using OAuth access token."""
    headers = {"Authorization": f"Bearer {access_token}"}

    profile_resp = httpx.get(
        f"{_PROFILE_URL}?projection=(id,localizedFirstName,localizedLastName,headline,vanityName)",
        headers=headers,
        timeout=10,
    )
    profile_resp.raise_for_status()
    data = profile_resp.json()

    first  = data.get("localizedFirstName", "")
    last   = data.get("localizedLastName",  "")
    vanity = data.get("vanityName", "")
    headline = data.get("headline", "")

    profile_url = f"https://www.linkedin.com/in/{vanity}" if vanity else ""

    return {
        "name":        f"{first} {last}".strip(),
        "headline":    headline,
        "profile_url": profile_url,
    }


def token_expiry_dt(expires_in: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=expires_in - 60)
