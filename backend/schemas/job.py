import uuid
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, HttpUrl

from backend.models.job import JobSource, JobStatus


class JobBase(BaseModel):
    title: str
    company: str
    location: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    salary_currency: str = "USD"
    source: JobSource = JobSource.MANUAL
    source_url: Optional[str] = None
    is_remote: bool = False
    skills_required: Optional[List[str]] = None


class JobCreate(JobBase):
    source_id: Optional[str] = None
    raw_data: Optional[dict] = None


class JobUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    requirements: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    status: Optional[JobStatus] = None
    skills_required: Optional[List[str]] = None


class JobResponse(JobBase):
    id: uuid.UUID
    status: JobStatus
    source_id: Optional[str] = None
    raw_data: Optional[dict] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class JobListResponse(BaseModel):
    items: List[JobResponse]
    total: int
    skip: int
    limit: int
