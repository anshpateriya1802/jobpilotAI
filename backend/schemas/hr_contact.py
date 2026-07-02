from __future__ import annotations
import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from backend.models.hr_contact import ConnectionStatus


class HRContactCreate(BaseModel):
    name: str
    title: Optional[str] = None
    company: str
    company_linkedin_url: Optional[str] = None
    profile_url: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    about: Optional[str] = None
    invite_message: Optional[str] = None
    notes: Optional[str] = None


class HRContactUpdate(BaseModel):
    title: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    about: Optional[str] = None
    connection_status: Optional[ConnectionStatus] = None
    invite_message: Optional[str] = None
    notes: Optional[str] = None


class HRContactResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    title: Optional[str]
    company: str
    company_linkedin_url: Optional[str]
    profile_url: Optional[str]
    email: Optional[str]
    phone: Optional[str]
    location: Optional[str]
    about: Optional[str]
    connection_status: ConnectionStatus
    invite_message: Optional[str]
    notes: Optional[str]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class HRContactListResponse(BaseModel):
    items: list[HRContactResponse]
    total: int
