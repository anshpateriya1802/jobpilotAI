import uuid
from typing import List, Optional, Tuple

from backend.core.exceptions import JobPilotError
from backend.models.job import Job, JobSource, JobStatus
from backend.repositories.job import JobRepository
from backend.schemas.job import JobCreate, JobUpdate


class NotFoundError(JobPilotError):
    def __init__(self, message: str = "Resource not found"):
        super().__init__(message=message, status_code=404)


class JobService:
    def __init__(self, job_repo: JobRepository):
        self.job_repo = job_repo

    async def create(self, job_in: JobCreate) -> Job:
        if job_in.source_url:
            existing = await self.job_repo.get_by_source_url(job_in.source_url)
            if existing:
                return existing
        return await self.job_repo.create(job_in.model_dump(exclude_none=False))

    async def get(self, job_id: uuid.UUID) -> Job:
        job = await self.job_repo.get(job_id)
        if not job:
            raise NotFoundError(f"Job {job_id} not found")
        return job

    async def update(self, job_id: uuid.UUID, job_in: JobUpdate) -> Job:
        job = await self.get(job_id)
        return await self.job_repo.update(job, job_in.model_dump(exclude_none=True))

    async def delete(self, job_id: uuid.UUID) -> None:
        deleted = await self.job_repo.delete(job_id)
        if not deleted:
            raise NotFoundError(f"Job {job_id} not found")

    async def search(
        self,
        query: Optional[str] = None,
        company: Optional[str] = None,
        location: Optional[str] = None,
        is_remote: Optional[bool] = None,
        status: JobStatus = JobStatus.ACTIVE,
        skip: int = 0,
        limit: int = 50,
    ) -> Tuple[List[Job], int]:
        return await self.job_repo.search(
            query=query,
            company=company,
            location=location,
            is_remote=is_remote,
            status=status,
            skip=skip,
            limit=limit,
        )

    async def upsert_from_scrape(self, job_in: JobCreate) -> Tuple[Job, bool]:
        """Returns (job, created). Deduplicates by source_url or source+source_id."""
        if job_in.source_url:
            existing = await self.job_repo.get_by_source_url(job_in.source_url)
            if existing:
                updated = await self.job_repo.update(existing, job_in.model_dump(exclude_none=True))
                return updated, False

        if job_in.source_id and job_in.source != JobSource.MANUAL:
            existing = await self.job_repo.get_by_source_id(job_in.source, job_in.source_id)
            if existing:
                updated = await self.job_repo.update(existing, job_in.model_dump(exclude_none=True))
                return updated, False

        job = await self.job_repo.create(job_in.model_dump())
        return job, True
