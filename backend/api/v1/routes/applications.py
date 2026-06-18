import json
import re
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_current_user
from backend.db.dependencies import get_db
from backend.models.application import Application, ApplicationStatus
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

SCREENSHOT_DIR = Path("/tmp/jobpilot_screenshots")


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


# ── Auto-apply ──────────────────────────────────────────────────────────────

class AutoApplyRequest(BaseModel):
    extra_fields: Optional[dict] = None  # user-supplied missing fields


class AutoApplyResponse(BaseModel):
    status: str  # "started" | "needs_info"
    missing_fields: list[dict] = []
    application: Optional[ApplicationResponse] = None


@router.post("/{application_id}/auto-apply", response_model=AutoApplyResponse)
async def trigger_auto_apply(
    application_id: uuid.UUID,
    req: AutoApplyRequest = AutoApplyRequest(),
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> AutoApplyResponse:
    from backend.workers.tasks.auto_apply import auto_apply_job
    from backend.services.resume_parser import build_apply_data, required_fields_missing

    app = await app_service.get(application_id, current_user.id)
    if not app.job or not app.job.source_url:
        raise HTTPException(status_code=400, detail="Job has no application URL")

    resume_text = getattr(current_user, "resume_text", None)
    user_profile = {
        "email": current_user.email,
        "full_name": current_user.full_name,
        "phone": getattr(current_user, "phone", None),
        "linkedin_url": getattr(current_user, "linkedin_url", None),
        "resume_path": getattr(current_user, "resume_path", None),
        "resume_url": getattr(current_user, "resume_url", None),
        "headline": getattr(current_user, "headline", None),
        "location": getattr(current_user, "location", None),
        "years_of_experience": getattr(current_user, "years_of_experience", None),
    }

    # Merge resume data + any extra fields supplied by user
    apply_data = build_apply_data(user_profile, resume_text)
    if req.extra_fields:
        apply_data.update(req.extra_fields)

    missing = required_fields_missing(apply_data)
    if missing:
        return AutoApplyResponse(status="needs_info", missing_fields=missing)

    updated = await app_service.update(
        application_id, current_user.id,
        ApplicationUpdate(status=ApplicationStatus.APPLYING, notes="Auto-apply started..."),
    )

    task = auto_apply_job.delay(str(application_id), app.job.source_url, apply_data)

    # Store task ID for cancellation
    updated = await app_service.update(
        application_id, current_user.id,
        ApplicationUpdate(notes=f"Auto-apply in progress... [task:{task.id}]"),
    )

    return AutoApplyResponse(
        status="started",
        missing_fields=[],
        application=ApplicationResponse.model_validate(updated),
    )


@router.delete("/{application_id}/auto-apply", response_model=ApplicationResponse)
async def cancel_auto_apply(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    """Cancel a running auto-apply task."""
    from backend.workers.celery_app import celery_app

    app = await app_service.get(application_id, current_user.id)

    # Extract task ID from notes
    task_id = None
    if app.notes:
        m = re.search(r"\[task:([^\]]+)\]", app.notes or "")
        if m:
            task_id = m.group(1)

    if task_id:
        celery_app.control.revoke(task_id, terminate=True, signal="SIGTERM")

    updated = await app_service.update(
        application_id, current_user.id,
        ApplicationUpdate(status=ApplicationStatus.SAVED, notes="Auto-apply cancelled by user"),
    )
    return ApplicationResponse.model_validate(updated)


# ── Screenshots ─────────────────────────────────────────────────────────────

@router.get("/{application_id}/screenshots")
async def get_screenshots(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    await app_service.get(application_id, current_user.id)

    index_path = SCREENSHOT_DIR / str(application_id) / "index.json"
    if not index_path.exists():
        return {"screenshots": [], "application_id": str(application_id)}

    screenshots = json.loads(index_path.read_text())
    return {"screenshots": screenshots, "application_id": str(application_id)}


@router.get("/{application_id}/screenshots/{name}")
async def get_screenshot_image(
    application_id: uuid.UUID,
    name: str,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
):
    await app_service.get(application_id, current_user.id)

    path = SCREENSHOT_DIR / str(application_id) / f"{name}.png"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Screenshot not found")
    return FileResponse(str(path), media_type="image/png")
