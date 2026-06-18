import json
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel

from backend.models.application import ApplicationStatus
from backend.schemas.job import JobResponse


class ApplicationCreate(BaseModel):
    job_id: uuid.UUID
    cover_letter: Optional[str] = None
    resume_url: Optional[str] = None
    notes: Optional[str] = None


class ApplicationUpdate(BaseModel):
    status: Optional[ApplicationStatus] = None
    cover_letter: Optional[str] = None
    resume_url: Optional[str] = None
    notes: Optional[str] = None


class EmailThread(BaseModel):
    id: str
    subject: str
    from_: str
    date: str
    snippet: str
    gmail_url: str


class ApplicationResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    job_id: uuid.UUID
    status: ApplicationStatus
    cover_letter: Optional[str] = None
    resume_url: Optional[str] = None
    notes: Optional[str] = None
    match_score: Optional[float] = None
    celery_task_id: Optional[str] = None
    email_threads: List[Dict[str, Any]] = []
    created_at: datetime
    updated_at: datetime
    job: Optional[JobResponse] = None

    model_config = {"from_attributes": True}

    @classmethod
    def model_validate(cls, obj, **kwargs):
        instance = super().model_validate(obj, **kwargs)
        raw = getattr(obj, "email_threads", None)
        if raw:
            try:
                instance.email_threads = json.loads(raw)
            except Exception:
                instance.email_threads = []
        return instance


class ApplicationListResponse(BaseModel):
    items: List[ApplicationResponse]
    total: int
    skip: int
    limit: int
