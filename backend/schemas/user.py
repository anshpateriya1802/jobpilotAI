import json
import uuid
from datetime import datetime
from typing import Optional, List

from pydantic import BaseModel, EmailStr, field_validator

from backend.models.user import UserRole


class CustomJobSite(BaseModel):
    name: str       # display name, e.g. "Naukri"
    url: str        # base URL, e.g. "https://naukri.com"


class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None


class UserCreate(UserBase):
    password: str

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    password: Optional[str] = None


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    headline: Optional[str] = None
    location: Optional[str] = None
    linkedin_url: Optional[str] = None
    resume_url: Optional[str] = None
    years_of_experience: Optional[int] = None
    target_roles: Optional[str] = None          # JSON list of strings
    salary_expectation_min: Optional[int] = None
    salary_expectation_max: Optional[int] = None
    preferred_work_mode: Optional[str] = None   # remote|hybrid|onsite|any
    preferred_locations: Optional[str] = None   # JSON list of strings
    linkedin_note_template: Optional[str] = None


class UserResponse(UserBase):
    id: uuid.UUID
    role: UserRole
    is_active: bool
    is_verified: bool
    created_at: datetime
    phone: Optional[str] = None
    headline: Optional[str] = None
    location: Optional[str] = None
    linkedin_url: Optional[str] = None
    resume_url: Optional[str] = None
    years_of_experience: Optional[int] = None
    has_resume: bool = False
    custom_job_sites: List[CustomJobSite] = []
    gmail_connected: bool = False
    gmail_last_sync: Optional[datetime] = None
    linkedin_oauth_connected: bool = False
    linkedin_session_connected: bool = False
    linkedin_li_name: Optional[str] = None
    linkedin_li_headline: Optional[str] = None
    linkedin_note_template: Optional[str] = None
    target_roles: List[str] = []
    salary_expectation_min: Optional[int] = None
    salary_expectation_max: Optional[int] = None
    preferred_work_mode: Optional[str] = None
    preferred_locations: List[str] = []

    model_config = {"from_attributes": True}

    @field_validator("target_roles", "preferred_locations", mode="before")
    @classmethod
    def parse_json_list(cls, v):
        if v is None:
            return []
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return []
        return v

    @field_validator("custom_job_sites", mode="before")
    @classmethod
    def parse_custom_job_sites(cls, v):
        if v is None:
            return []
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return []
        return v

    @field_validator("gmail_connected", "linkedin_oauth_connected", "linkedin_session_connected", mode="before")
    @classmethod
    def coerce_bool_flags(cls, v):
        if v is None:
            return False
        return bool(v)

    @classmethod
    def model_validate(cls, obj, **kwargs):
        # Inject derived/computed fields before Pydantic validates
        if hasattr(obj, "__dict__") or hasattr(obj, "__mapper__"):
            kwargs.setdefault("context", {})
            # Pass extra attrs that don't exist as real columns
            extra = {
                "has_resume":                bool(getattr(obj, "resume_path", None) or getattr(obj, "resume_url", None)),
                "gmail_connected":           bool(getattr(obj, "gmail_refresh_token", None)),
                "linkedin_oauth_connected":  bool(getattr(obj, "linkedin_access_token", None)),
                "linkedin_session_connected": bool(getattr(obj, "linkedin_li_at", None)),
            }
            # Build a wrapper so Pydantic sees these attrs
            class _Proxy:
                def __init__(self, inner, overrides):
                    self._inner = inner
                    self._overrides = overrides
                def __getattr__(self, name):
                    if name in self._overrides:
                        return self._overrides[name]
                    return getattr(self._inner, name)
            obj = _Proxy(obj, extra)
        return super().model_validate(obj, **kwargs)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: str
    type: str


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str
