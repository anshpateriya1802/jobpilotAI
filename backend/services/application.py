import uuid
from typing import List, Optional, Tuple

from backend.core.exceptions import JobPilotError
from backend.models.application import Application, ApplicationStatus
from backend.repositories.application import ApplicationRepository
from backend.repositories.job import JobRepository
from backend.schemas.application import ApplicationCreate, ApplicationUpdate
from backend.services.job import NotFoundError


class ConflictError(JobPilotError):
    def __init__(self, message: str = "Resource already exists"):
        super().__init__(message=message, status_code=409)


class ForbiddenError(JobPilotError):
    def __init__(self, message: str = "Access denied"):
        super().__init__(message=message, status_code=403)


class ApplicationService:
    def __init__(
        self,
        application_repo: ApplicationRepository,
        job_repo: JobRepository,
    ):
        self.application_repo = application_repo
        self.job_repo = job_repo

    async def create(self, user_id: uuid.UUID, app_in: ApplicationCreate) -> Application:
        job = await self.job_repo.get(app_in.job_id)
        if not job:
            raise NotFoundError(f"Job {app_in.job_id} not found")

        existing = await self.application_repo.get_by_user_and_job(user_id, app_in.job_id)
        if existing:
            raise ConflictError("Already applied to this job")

        app = await self.application_repo.create({
            "user_id": user_id,
            **app_in.model_dump(),
        })
        return await self.application_repo.get_with_job(app.id)

    async def get(self, application_id: uuid.UUID, user_id: uuid.UUID) -> Application:
        app = await self.application_repo.get_with_job(application_id)
        if not app:
            raise NotFoundError(f"Application {application_id} not found")
        if app.user_id != user_id:
            raise ForbiddenError()
        return app

    async def update(
        self, application_id: uuid.UUID, user_id: uuid.UUID, app_in: ApplicationUpdate
    ) -> Application:
        app = await self.get(application_id, user_id)
        return await self.application_repo.update(app, app_in.model_dump(exclude_none=True))

    async def delete(self, application_id: uuid.UUID, user_id: uuid.UUID) -> None:
        app = await self.get(application_id, user_id)
        await self.application_repo.delete(app.id)

    async def list_for_user(
        self,
        user_id: uuid.UUID,
        status: Optional[ApplicationStatus] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> Tuple[List[Application], int]:
        return await self.application_repo.list_by_user(user_id, status, skip, limit)
