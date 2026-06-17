import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_current_user
from backend.db.dependencies import get_db
from backend.models.application import ApplicationStatus
from backend.models.user import User
from backend.repositories.application import ApplicationRepository
from backend.repositories.job import JobRepository
from backend.schemas.application import (
    ApplicationCreate,
    ApplicationListResponse,
    ApplicationResponse,
    ApplicationUpdate,
)
from backend.services.application import ApplicationService

router = APIRouter(prefix="/applications", tags=["Applications"])


def get_application_service(db: AsyncSession = Depends(get_db)) -> ApplicationService:
    return ApplicationService(ApplicationRepository(db), JobRepository(db))


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
async def create_application(
    app_in: ApplicationCreate,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    app = await app_service.create(current_user.id, app_in)
    return ApplicationResponse.model_validate(app)


@router.get("", response_model=ApplicationListResponse)
async def list_applications(
    status: Optional[ApplicationStatus] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationListResponse:
    apps, total = await app_service.list_for_user(current_user.id, status, skip, limit)
    return ApplicationListResponse(
        items=[ApplicationResponse.model_validate(a) for a in apps],
        total=total, skip=skip, limit=limit,
    )


@router.get("/{application_id}", response_model=ApplicationResponse)
async def get_application(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    app = await app_service.get(application_id, current_user.id)
    return ApplicationResponse.model_validate(app)


@router.patch("/{application_id}", response_model=ApplicationResponse)
async def update_application(
    application_id: uuid.UUID,
    app_in: ApplicationUpdate,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    app = await app_service.update(application_id, current_user.id, app_in)
    return ApplicationResponse.model_validate(app)


@router.delete("/{application_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_application(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> None:
    await app_service.delete(application_id, current_user.id)
