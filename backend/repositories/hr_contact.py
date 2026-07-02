from __future__ import annotations
import uuid
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.hr_contact import HRContact
from backend.repositories.base import BaseRepository


class HRContactRepository(BaseRepository[HRContact]):
    def __init__(self, db: AsyncSession):
        super().__init__(HRContact, db)

    async def list_for_user(
        self,
        user_id: uuid.UUID,
        company: Optional[str] = None,
        skip: int = 0,
        limit: int = 100,
    ) -> Tuple[List[HRContact], int]:
        q = select(HRContact).where(HRContact.user_id == user_id)
        if company:
            q = q.where(HRContact.company.ilike(f"%{company}%"))
        count_q = select(func.count()).select_from(q.subquery())
        total = (await self.db_session.execute(count_q)).scalar_one()
        q = q.order_by(HRContact.created_at.desc()).offset(skip).limit(limit)
        rows = list((await self.db_session.execute(q)).scalars().all())
        return rows, total

    async def get_for_user(self, contact_id: uuid.UUID, user_id: uuid.UUID) -> Optional[HRContact]:
        result = await self.db_session.execute(
            select(HRContact).where(HRContact.id == contact_id, HRContact.user_id == user_id)
        )
        return result.scalar_one_or_none()

    async def get_by_profile_url(self, user_id: uuid.UUID, profile_url: str) -> Optional[HRContact]:
        result = await self.db_session.execute(
            select(HRContact).where(HRContact.user_id == user_id, HRContact.profile_url == profile_url)
        )
        return result.scalar_one_or_none()
