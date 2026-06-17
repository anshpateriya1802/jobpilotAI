import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, status

from backend.api.v1.dependencies import get_current_user
from backend.db.dependencies import get_db
from backend.models.job import JobStatus
from backend.models.user import User, UserRole
from backend.repositories.job import JobRepository
from backend.schemas.job import JobCreate, JobListResponse, JobResponse, JobUpdate
from backend.services.job import JobService
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/jobs", tags=["Jobs"])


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
