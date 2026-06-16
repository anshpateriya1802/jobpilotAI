from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.session import AsyncSessionFactory


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionFactory() as session:
        async with session.begin():
            try:
                yield session
            except Exception:
                await session.rollback()
                raise
