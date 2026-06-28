import asyncio
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, model_validator

from backend.api.v1.dependencies import get_current_user
from backend.db.dependencies import get_db
from backend.models.job import JobStatus
from backend.models.user import User
from backend.repositories.job import JobRepository
from backend.schemas.job import JobCreate, JobListResponse, JobResponse, JobUpdate
from backend.services.job import JobService
from sqlalchemy.ext.asyncio import AsyncSession


router = APIRouter(prefix="/jobs", tags=["Jobs"])

_executor = ThreadPoolExecutor(max_workers=4)


class ScrapeRequest(BaseModel):
    query: str = ""
    location: Optional[str] = None
    results_wanted: int = 20
    is_remote: Optional[bool] = None
    job_type: Optional[str] = None
    experience_level: Optional[str] = None
    hours_old: Optional[int] = None
    custom_site_urls: Optional[list[str]] = None
    # Explicit platform selection — if None/empty, scrape all defaults
    sites: Optional[list[str]] = None
    # Company-specific search across all platforms
    company_name: Optional[str] = None

    @model_validator(mode="after")
    def require_query_or_company(self):
        if not self.query.strip() and not (self.company_name or "").strip():
            raise ValueError("Provide query or company_name")
        return self


def get_job_service(db: AsyncSession = Depends(get_db)) -> JobService:
    return JobService(JobRepository(db))


@router.get("", response_model=JobListResponse)
async def list_jobs(
    q: Optional[str] = Query(None, description="Search title/description"),
    company: Optional[str] = None,
    location: Optional[str] = None,
    is_remote: Optional[bool] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    job_service: JobService = Depends(get_job_service),
) -> JobListResponse:
    jobs, total = await job_service.search(
        query=q, company=company, location=location,
        is_remote=is_remote, skip=skip, limit=limit,
    )
    return JobListResponse(
        items=[JobResponse.model_validate(j) for j in jobs],
        total=total, skip=skip, limit=limit,
    )


@router.post("/scrape", response_model=JobListResponse)
async def scrape_jobs(
    req: ScrapeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobListResponse:
    """Scrape jobs from all sources for a query, upsert to DB, return results."""
    from backend.scraper.providers.jobspy_provider import scrape_sync

    # Merge user's saved custom sites with any explicitly passed ones
    import json as _json
    user_custom_urls = []
    raw_sites = getattr(current_user, "custom_job_sites", None)
    if raw_sites:
        try:
            user_custom_urls = [s["url"] for s in _json.loads(raw_sites) if s.get("url")]
        except Exception:
            pass
    all_custom = list(dict.fromkeys((req.custom_site_urls or []) + user_custom_urls))

    loop = asyncio.get_event_loop()
    job_list: list[JobCreate] = await loop.run_in_executor(
        _executor,
        lambda: scrape_sync(
            req.query, req.location, req.results_wanted,
            req.is_remote, req.job_type, req.experience_level,
            req.hours_old, all_custom, req.sites or [],
            req.company_name or None,
        ),
    )

    job_service = JobService(JobRepository(db))
    saved: list[JobResponse] = []
    for job_in in job_list:
        job, _ = await job_service.upsert_from_scrape(job_in)
        saved.append(JobResponse.model_validate(job))

    return JobListResponse(items=saved, total=len(saved), skip=0, limit=len(saved))


@router.get("/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: uuid.UUID,
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    job = await job_service.get(job_id)
    return JobResponse.model_validate(job)


@router.post("", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    job_in: JobCreate,
    current_user: User = Depends(get_current_user),
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    job = await job_service.create(job_in)
    return JobResponse.model_validate(job)


@router.patch("/{job_id}", response_model=JobResponse)
async def update_job(
    job_id: uuid.UUID,
    job_in: JobUpdate,
    current_user: User = Depends(get_current_user),
    job_service: JobService = Depends(get_job_service),
) -> JobResponse:
    job = await job_service.update(job_id, job_in)
    return JobResponse.model_validate(job)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    job_service: JobService = Depends(get_job_service),
) -> None:
    await job_service.delete(job_id)
