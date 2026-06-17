import uuid
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.models.application import Application, ApplicationStatus
from backend.repositories.base import BaseRepository


class ApplicationRepository(BaseRepository[Application]):
    def __init__(self, db_session: AsyncSession):
        super().__init__(Application, db_session)

    async def get_with_job(self, id: uuid.UUID) -> Optional[Application]:
        result = await self.db_session.execute(
            select(Application)
            .options(selectinload(Application.job))
            .where(Application.id == id)
        )
        return result.scalar_one_or_none()

    async def get_by_user_and_job(
        self, user_id: uuid.UUID, job_id: uuid.UUID
    ) -> Optional[Application]:
        result = await self.db_session.execute(
            select(Application).where(
                Application.user_id == user_id, Application.job_id == job_id
            )
        )
        return result.scalar_one_or_none()

    async def list_by_user(
        self,
        user_id: uuid.UUID,
        status: Optional[ApplicationStatus] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> Tuple[List[Application], int]:
        stmt = (
            select(Application)
            .options(selectinload(Application.job))
            .where(Application.user_id == user_id)
        )
        if status:
            stmt = stmt.where(Application.status == status)

        count_result = await self.db_session.execute(
            select(func.count()).select_from(
                select(Application).where(Application.user_id == user_id).subquery()
            )
        )
        total = count_result.scalar_one()

        stmt = stmt.offset(skip).limit(limit).order_by(Application.created_at.desc())
        result = await self.db_session.execute(stmt)
        return list(result.scalars().all()), total
