from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.job import Job, JobSource, JobStatus
from backend.repositories.base import BaseRepository


class JobRepository(BaseRepository[Job]):
    def __init__(self, db_session: AsyncSession):
        super().__init__(Job, db_session)

    async def get_by_source_url(self, source_url: str) -> Optional[Job]:
        result = await self.db_session.execute(
            select(Job).where(Job.source_url == source_url)
        )
        return result.scalar_one_or_none()

    async def get_by_source_id(self, source: JobSource, source_id: str) -> Optional[Job]:
        result = await self.db_session.execute(
            select(Job).where(Job.source == source, Job.source_id == source_id)
        )
        return result.scalar_one_or_none()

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
        stmt = select(Job).where(Job.status == status)

        if query:
            stmt = stmt.where(
                Job.title.ilike(f"%{query}%") | Job.description.ilike(f"%{query}%")
            )
        if company:
            stmt = stmt.where(Job.company.ilike(f"%{company}%"))
        if location:
            stmt = stmt.where(Job.location.ilike(f"%{location}%"))
        if is_remote is not None:
            stmt = stmt.where(Job.is_remote == is_remote)

        count_result = await self.db_session.execute(
            select(func.count()).select_from(stmt.subquery())
        )
        total = count_result.scalar_one()

        stmt = stmt.offset(skip).limit(limit).order_by(Job.created_at.desc())
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all()), total
