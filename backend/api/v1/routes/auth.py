import json
import shutil
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_auth_service, get_current_user
from backend.db.dependencies import get_db
from backend.models.user import User
from backend.repositories.user import UserRepository
from backend.schemas.user import (
    CustomJobSite,
    LoginRequest,
    RefreshRequest,
    TokenResponse,
    UserCreate,
    UserProfileUpdate,
    UserResponse,
)
from backend.services.auth import AuthService
from backend.services.resume_parser import extract_text

RESUME_DIR = Path("/tmp/jobpilot_resumes")
RESUME_DIR.mkdir(exist_ok=True)

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".doc"}

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(
    user_in: UserCreate,
    auth_service: AuthService = Depends(get_auth_service),
) -> UserResponse:
    user = await auth_service.register(user_in)
    return UserResponse.model_validate(user)


@router.post("/login", response_model=TokenResponse)
async def login(
    login_in: LoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    return await auth_service.login(login_in.email, login_in.password)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    refresh_in: RefreshRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    return await auth_service.refresh(refresh_in.refresh_token)


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.patch("/profile", response_model=UserResponse)
async def update_profile(
    profile_in: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    updated = await user_repo.update(user, profile_in.model_dump(exclude_none=True))
    return UserResponse.model_validate(updated)


@router.post("/resume", response_model=UserResponse)
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Only PDF and DOCX allowed. Got: {ext or 'unknown'}",
        )

    dest = RESUME_DIR / f"{current_user.id}{ext}"
    with dest.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        resume_text = extract_text(str(dest))
    except Exception:
        resume_text = ""

    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    updated = await user_repo.update(
        user,
        {"resume_path": str(dest), "resume_text": resume_text},
    )
    return UserResponse.model_validate(updated)


@router.get("/sites", response_model=list[CustomJobSite])
async def list_custom_sites(current_user: User = Depends(get_current_user)) -> list[CustomJobSite]:
    raw = getattr(current_user, "custom_job_sites", None)
    if not raw:
        return []
    try:
        return [CustomJobSite(**s) for s in json.loads(raw)]
    except Exception:
        return []


@router.post("/sites", response_model=list[CustomJobSite])
async def add_custom_site(
    site: CustomJobSite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CustomJobSite]:
    import asyncio
    from concurrent.futures import ThreadPoolExecutor
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    existing = json.loads(user.custom_job_sites or "[]")
    if any(s.get("url") == site.url for s in existing):
        return [CustomJobSite(**s) for s in existing]
    existing.append(site.model_dump())
    await user_repo.update(user, {"custom_job_sites": json.dumps(existing)})

    # Background: probe strategy so it's cached before first scrape
    # Only for sites not already handled by jobspy/_DEDICATED_SCRAPERS
    _KNOWN = {"linkedin", "indeed", "glassdoor", "ziprecruiter", "naukri", "internshala",
               "zip_recruiter", "bayt", "bdjobs", "shine", "monster", "foundit"}
    from urllib.parse import urlparse
    domain = urlparse(site.url).netloc.lower().lstrip("www.").split(".")[0]
    if domain not in _KNOWN:
        async def _probe():
            from backend.scraper.adaptive import probe_site_sync
            loop = asyncio.get_running_loop()
            with ThreadPoolExecutor(max_workers=1) as ex:
                await loop.run_in_executor(ex, probe_site_sync, site.url)
        asyncio.create_task(_probe())

    return [CustomJobSite(**s) for s in existing]


@router.delete("/sites", response_model=list[CustomJobSite])
async def remove_custom_site(
    site: CustomJobSite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CustomJobSite]:
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    existing = json.loads(user.custom_job_sites or "[]")
    updated = [s for s in existing if s.get("url") != site.url]
    await user_repo.update(user, {"custom_job_sites": json.dumps(updated)})
    return [CustomJobSite(**s) for s in updated]


@router.get("/searches")
async def list_saved_searches(current_user: User = Depends(get_current_user)) -> list[dict]:
    raw = getattr(current_user, "saved_searches", None)
    if not raw:
        return []
    try:
        return json.loads(raw)
    except Exception:
        return []


@router.post("/searches")
async def save_search(
    search: dict,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    import uuid as _uuid
    from datetime import datetime, timezone
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    existing = json.loads(getattr(user, "saved_searches", None) or "[]")
    new_search = {
        "id": str(_uuid.uuid4()),
        "label": search.get("label", "").strip() or search.get("query", ""),
        "query": search.get("query", ""),
        "company_name": search.get("company_name", ""),
        "location": search.get("location", ""),
        "sites": search.get("sites") or [],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    existing.append(new_search)
    await user_repo.update(user, {"saved_searches": json.dumps(existing)})
    return existing


@router.delete("/searches/{search_id}")
async def delete_saved_search(
    search_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    existing = json.loads(getattr(user, "saved_searches", None) or "[]")
    updated = [s for s in existing if s.get("id") != search_id]
    await user_repo.update(user, {"saved_searches": json.dumps(updated)})
    return updated


@router.post("/searches/{search_id}/run")
async def run_saved_search(
    search_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Re-run a saved search and return new jobs since last run. Updates last_run_at + seen job ids."""
    from datetime import datetime, timezone
    user_repo = UserRepository(db)
    user = await user_repo.get(current_user.id)
    searches: list[dict] = json.loads(getattr(user, "saved_searches", None) or "[]")
    search = next((s for s in searches if s.get("id") == search_id), None)
    if not search:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Saved search not found")

    import asyncio
    from concurrent.futures import ThreadPoolExecutor
    from backend.scraper.providers.jobspy_provider import scrape_sync
    from backend.services.job import JobService
    from backend.repositories.job import JobRepository
    from backend.schemas.job import JobCreate

    loop = asyncio.get_running_loop()
    _exec = ThreadPoolExecutor(max_workers=2)
    job_list: list[JobCreate] = await loop.run_in_executor(
        _exec,
        lambda: scrape_sync(
            search.get("query") or "",
            search.get("location") or None,
            20, None, None, None, None, [], search.get("sites") or [],
            search.get("company_name") or None,
        ),
    )
    job_service = JobService(JobRepository(db))
    jobs = []
    for job_in in job_list:
        job, _ = await job_service.upsert_from_scrape(job_in)
        jobs.append({"id": str(job.id), "title": job.title, "company": job.company,
                     "location": job.location, "external_id": job.external_id,
                     "source": job.source, "job_url": job.job_url})

    seen_ids: set = set(search.get("seen_ids") or [])
    new_jobs = [j for j in jobs if j.get("external_id") and j["external_id"] not in seen_ids]
    all_ids = list(seen_ids | {j["external_id"] for j in jobs if j.get("external_id")})

    for s in searches:
        if s.get("id") == search_id:
            s["last_run_at"] = datetime.now(timezone.utc).isoformat()
            s["last_count"] = len(jobs)
            s["new_count"] = len(new_jobs)
            s["seen_ids"] = all_ids[-200:]
            break

    await user_repo.update(user, {"saved_searches": json.dumps(searches)})
    return {"jobs": jobs, "new_count": len(new_jobs), "total": len(jobs), "search": search}


@router.post("/suggestions")
async def get_search_suggestions(current_user: User = Depends(get_current_user)) -> dict:
    """AI: analyze resume and return suggested job titles + target companies."""
    resume_text = getattr(current_user, "resume_text", None) or ""
    if not resume_text:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Upload a resume first to get suggestions.")

    from backend.ai.registry import get_ai_provider
    from backend.ai.base import CompletionRequest
    import json as _json

    prompt = (
        "Analyze this resume and suggest the best job search terms for this candidate.\n\n"
        f"Resume:\n{resume_text[:3000]}\n\n"
        "Return JSON only:\n"
        "{\n"
        "  \"roles\": [str],\n"
        "  \"target_companies\": [{\"name\": str, \"reason\": str}],\n"
        "  \"skills_highlight\": [str],\n"
        "  \"seniority\": str,\n"
        "  \"tip\": str\n"
        "}\n\n"
        "roles: 5 specific job titles that match this candidate's experience (be specific, not generic).\n"
        "target_companies: 5 companies that would be a great fit and why.\n"
        "skills_highlight: 6 key skills from the resume that should be emphasized in searches.\n"
        "seniority: one of junior/mid/senior/lead/staff/principal.\n"
        "tip: one specific actionable tip to improve their job search."
    )
    try:
        provider = get_ai_provider()
        req = CompletionRequest(messages=[provider.user_message(prompt)])
        resp = await provider.complete(req)
        result = _json.loads(resp.content)
        return {"suggestions": result}
    except ValueError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")


@router.get("/resume/parsed")
async def get_parsed_resume(current_user: User = Depends(get_current_user)) -> dict:
    if not current_user.resume_text:
        raise HTTPException(status_code=404, detail="No resume uploaded or parsed yet")
    from backend.services.resume_parser import parse_resume
    data = parse_resume(current_user.resume_text)
    preview = (current_user.resume_text or "")[:800]
    return {"parsed": data, "raw_text_preview": preview}


@router.get("/resume")
async def download_resume(current_user: User = Depends(get_current_user)):
    if not current_user.resume_path:
        raise HTTPException(status_code=404, detail="No resume uploaded")
    path = Path(current_user.resume_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Resume file not found")
    ext = path.suffix.lower()
    media = "application/pdf" if ext == ".pdf" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return FileResponse(str(path), media_type=media, filename=f"resume{ext}")
