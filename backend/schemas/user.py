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

    model_config = {"from_attributes": True}

    @classmethod
    def model_validate(cls, obj, **kwargs):
        instance = super().model_validate(obj, **kwargs)
        instance.has_resume = bool(getattr(obj, "resume_path", None) or getattr(obj, "resume_url", None))
        raw = getattr(obj, "custom_job_sites", None)
        if raw:
            try:
                instance.custom_job_sites = [CustomJobSite(**s) for s in json.loads(raw)]
            except Exception:
                instance.custom_job_sites = []
        instance.gmail_connected = bool(getattr(obj, "gmail_refresh_token", None))
        instance.gmail_last_sync = getattr(obj, "gmail_last_sync", None)
        return instance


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
