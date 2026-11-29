import asyncio
import json
import re
import struct
import uuid
import zlib
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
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


def _extract_json_object(text: str) -> dict:
    """Best-effort parse of a JSON object from LLM output.

    Language models frequently wrap JSON in markdown code fences or surround it
    with prose, and a response can be cut short if it hits the output token
    limit. Strip fences and extract the outermost {...} before parsing so a
    well-formed object is not rejected just because of wrapping.
    """
    if not text or not text.strip():
        raise ValueError("Empty AI response: no JSON object returned.")

    s = text.strip()

    # Strip markdown code fences (```json ... ``` or ``` ... ```).
    if s.startswith("```"):
        first_newline = s.find("\n")
        s = s[first_newline + 1:] if first_newline != -1 else s[3:]
        stripped = s.rstrip()
        if stripped.endswith("```"):
            s = stripped[:-3]
    s = s.strip()

    try:
        parsed = json.loads(s)
    except json.JSONDecodeError:
        parsed = None

    if isinstance(parsed, dict):
        return parsed

    # Fall back to the outermost { ... } span (ignores leading/trailing prose).
    start = s.find("{")
    end = s.rfind("}")
    if start != -1 and end != -1 and end > start:
        candidate = s[start:end + 1]
        parsed = json.loads(candidate)  # raises JSONDecodeError if truly malformed
        if isinstance(parsed, dict):
            return parsed

    raise ValueError("AI response did not contain a valid JSON object.")


async def _compute_match_score_bg(application_id: uuid.UUID, resume_text: str, job_desc: str) -> None:
    """Background task: compute AI match score and persist to application."""
    try:
        from backend.ai.registry import get_ai_provider
        from backend.ai.base import CompletionRequest
        from backend.db.session import AsyncSessionFactory
        from backend.repositories.application import ApplicationRepository as AR

        prompt = (
            "Score how well this resume matches this job on a scale 0.0–1.0.\n"
            "Return JSON only: {\"score\": float, \"reasons\": [str]}\n\n"
            f"Job:\n{job_desc[:3000]}\n\nResume:\n{resume_text[:3000]}"
        )
        provider = get_ai_provider()
        req = CompletionRequest(messages=[provider.user_message(prompt)])
        resp = await provider.complete(req)
        result = _extract_json_object(resp.content)
        score = float(result.get("score", 0.0))
        async with AsyncSessionFactory() as session:
            async with session.begin():
                repo = AR(session)
                app = await repo.get(application_id)
                if app:
                    await repo.update(app, {"match_score": score})
    except Exception:
        pass  # non-critical background task


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
async def create_application(
    app_in: ApplicationCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> ApplicationResponse:
    app = await app_service.create(current_user.id, app_in)
    # Trigger match score computation if user has resume and job has description
    resume_text = getattr(current_user, "resume_text", None)
    job_desc = (app.job.description or "") if app.job else ""
    if resume_text and job_desc:
        background_tasks.add_task(
            _compute_match_score_bg, app.id, resume_text,
            f"{app.job.title or ''}\n{job_desc}"
        )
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


@router.post("/{application_id}/match-score")
async def trigger_match_score(
    application_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    """Recompute AI match score between user resume and job description."""
    app = await app_service.get(application_id, current_user.id)
    resume_text = getattr(current_user, "resume_text", None)
    if not resume_text:
        raise HTTPException(status_code=400, detail="No resume found. Upload your resume in Profile first.")
    job_desc = (app.job.description or "") if app.job else ""
    if not job_desc:
        raise HTTPException(status_code=400, detail="Job has no description to match against.")
    background_tasks.add_task(
        _compute_match_score_bg, app.id, resume_text,
        f"{app.job.title or ''}\n{job_desc}"
    )
    return {"status": "computing", "application_id": str(application_id)}


@router.post("/{application_id}/cover-letter")
async def generate_cover_letter(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    """Generate AI cover letter using user resume + job description, save to application."""
    app = await app_service.get(application_id, current_user.id)
    resume_text = getattr(current_user, "resume_text", None)
    if not resume_text:
        raise HTTPException(status_code=400, detail="No resume found. Upload your resume in Profile first.")
    job = app.job
    if not job:
        raise HTTPException(status_code=400, detail="Job not found for this application.")

    try:
        from backend.ai.registry import get_ai_provider
        from backend.ai.base import CompletionRequest
        from backend.repositories.application import ApplicationRepository as AR

        name = getattr(current_user, "full_name", None) or getattr(current_user, "email", "")
        prompt = (
            f"Write a concise, professional cover letter for this job application.\n\n"
            f"Candidate name: {name}\n"
            f"Job title: {job.title or 'the position'}\n"
            f"Company: {job.company or 'the company'}\n"
            f"Job description:\n{(job.description or '')[:2000]}\n\n"
            f"Candidate resume:\n{resume_text[:2500]}\n\n"
            "Return only the cover letter text, no extra commentary. "
            "Keep it to 3 short paragraphs."
        )
        provider = get_ai_provider()
        req = CompletionRequest(messages=[provider.user_message(prompt)])
        resp = await provider.complete(req)
        cover_letter = resp.content.strip()

        repo = AR(db)
        raw_app = await repo.get(application_id)
        if raw_app:
            await repo.update(raw_app, {"cover_letter": cover_letter})
            await db.commit()

        return {"cover_letter": cover_letter, "application_id": str(application_id)}
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {str(e)}")


@router.post("/{application_id}/interview-prep")
async def generate_interview_prep(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    """Generate tailored interview questions + tips for this job/company."""
    app = await app_service.get(application_id, current_user.id)
    job = app.job
    if not job:
        raise HTTPException(status_code=400, detail="Job not found for this application.")

    try:
        from backend.ai.registry import get_ai_provider
        from backend.ai.base import CompletionRequest

        resume_snippet = (getattr(current_user, "resume_text", None) or "")[:1500]
        prompt = (
            f"You are a senior interviewer preparing a candidate for a job interview.\n\n"
            f"Job title: {job.title or 'the role'}\n"
            f"Company: {job.company or 'the company'}\n"
            f"Job description:\n{(job.description or '')[:2000]}\n\n"
            f"Candidate resume highlights:\n{resume_snippet}\n\n"
            "Generate:\n"
            "1. 5 likely technical/role-specific interview questions with ideal answer frameworks\n"
            "2. 3 behavioral questions (STAR format hints)\n"
            "3. 2 questions the candidate should ask the interviewer\n"
            "4. One key tip for this specific company/role\n\n"
            "Format as JSON: {\"technical\": [{\"q\": str, \"hint\": str}], "
            "\"behavioral\": [{\"q\": str, \"hint\": str}], "
            "\"to_ask\": [str], \"tip\": str}"
        )
        provider = get_ai_provider()
        req = CompletionRequest(messages=[provider.user_message(prompt)])
        resp = await provider.complete(req)
        import json as _json
        result = _json.loads(resp.content)
        return {"prep": result, "application_id": str(application_id)}
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {str(e)}")


@router.post("/{application_id}/draft-email")
async def draft_email(
    application_id: uuid.UUID,
    body: dict,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    """AI: draft a follow-up / thank-you / inquiry email for this application."""
    app = await app_service.get(application_id, current_user.id)
    job = app.job
    if not job:
        raise HTTPException(status_code=400, detail="Job not found for this application.")

    email_type = body.get("type", "follow_up")
    type_hints = {
        "follow_up": "a polite follow-up email asking about the status of the application, sent 1-2 weeks after applying",
        "thank_you": "a thank-you email after an interview, expressing appreciation and reiterating interest",
        "withdraw": "a professional email to withdraw the application gracefully",
        "inquiry": "an initial cold outreach / inquiry email about potential opportunities at the company",
    }
    hint = type_hints.get(email_type, type_hints["follow_up"])

    try:
        from backend.ai.registry import get_ai_provider
        from backend.ai.base import CompletionRequest

        candidate_name = getattr(current_user, "full_name", None) or "the candidate"
        resume_snippet = (getattr(current_user, "resume_text", None) or "")[:800]

        prompt = (
            f"Draft {hint}.\n\n"
            f"Candidate: {candidate_name}\n"
            f"Job title: {job.title or 'the role'}\n"
            f"Company: {job.company or 'the company'}\n"
            f"Application status: {app.status}\n"
            f"Resume highlights:\n{resume_snippet}\n\n"
            "Return JSON only: {\"subject\": str, \"body\": str}\n"
            "Keep the email concise (3-4 sentences for follow-up/thank-you, 5-6 for inquiry). "
            "Professional but warm tone. No placeholder brackets — fill in all content."
        )
        provider = get_ai_provider()
        req = CompletionRequest(messages=[provider.user_message(prompt)])
        resp = await provider.complete(req)
        import json as _json
        result = _json.loads(resp.content)
        return {"email": result, "application_id": str(application_id), "type": email_type}
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {str(e)}")


@router.post("/{application_id}/tailor-resume")
async def tailor_resume(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    """AI: suggest specific resume edits to match this job's requirements."""
    app = await app_service.get(application_id, current_user.id)
    job = app.job
    if not job:
        raise HTTPException(status_code=400, detail="Job not found for this application.")
    resume_text = getattr(current_user, "resume_text", None) or ""
    if not resume_text:
        raise HTTPException(status_code=400, detail="Upload a resume first.")

    try:
        from backend.ai.registry import get_ai_provider
        from backend.ai.base import CompletionRequest

        prompt = (
            f"You are a professional resume coach. Analyze this job description and resume, "
            f"then provide specific actionable suggestions to tailor the resume for the job.\n\n"
            f"Job title: {job.title or 'the role'}\n"
            f"Company: {job.company or 'the company'}\n"
            f"Job description:\n{(job.description or '')[:2500]}\n\n"
            f"Current resume:\n{resume_text[:2500]}\n\n"
            "Return JSON only (no markdown code fences, no extra commentary):\n"
            "{\"suggestions\": [{\"section\": str, \"issue\": str, \"action\": str, \"example\": str}], "
            "\"keywords_missing\": [str], \"keywords_present\": [str], \"overall_fit\": str}\n"
            "Keep the output concise so it is never truncated: at most 6 suggestions, "
            "short example strings, and at most 15 keywords per list."
        )
        provider = get_ai_provider()
        req = CompletionRequest(
            messages=[provider.user_message(prompt)],
            max_tokens=8192,
        )
        resp = await provider.complete(req)
        result = _extract_json_object(resp.content)
        return {"tailoring": result, "application_id": str(application_id)}
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {str(e)}")


@router.post("/{application_id}/timeline")
async def add_timeline_event(
    application_id: uuid.UUID,
    event: dict,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Append a note/event to application timeline stored in notes field."""
    from datetime import datetime, timezone
    import json as _json
    app = await app_service.get(application_id, current_user.id)
    repo = ApplicationRepository(db)

    raw = getattr(app, "notes", None) or ""
    try:
        timeline: list = _json.loads(raw) if raw.startswith("[") else []
    except Exception:
        timeline = []

    entry = {
        "id": str(uuid.uuid4()),
        "type": event.get("type", "note"),
        "text": str(event.get("text", ""))[:2000],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    timeline.append(entry)
    await repo.update(app, {"notes": _json.dumps(timeline)})
    return {"timeline": timeline, "application_id": str(application_id)}


@router.get("/{application_id}/timeline")
async def get_timeline(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> dict:
    import json as _json
    app = await app_service.get(application_id, current_user.id)
    raw = getattr(app, "notes", None) or ""
    try:
        timeline = _json.loads(raw) if raw.startswith("[") else []
    except Exception:
        timeline = []
    return {"timeline": timeline, "application_id": str(application_id)}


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


# ── Auto-apply simulation ────────────────────────────────────────────────────

_SIM_STEPS = [
    ("01_opening",        "Opening job listing page…",          (15, 18, 30)),
    ("02_apply_button",   "Found Apply button — clicking…",     (15, 30, 28)),
    ("03_filling_form",   "Filling contact info & resume…",     (25, 15, 40)),
    ("04_uploading",      "Uploading resume file…",             (40, 22, 12)),
    ("05_submitted",      "Application submitted successfully!", (12, 38, 22)),
]


def _render_sim_screenshot(step_label: str, step_num: int, total: int, bg: tuple) -> bytes:
    """Render a realistic-looking dark-UI screenshot PNG using PIL."""
    try:
        from PIL import Image, ImageDraw, ImageFont
        W, H = 960, 600
        img = Image.new("RGB", (W, H), color=(bg[0], bg[1], bg[2]))
        draw = ImageDraw.Draw(img)

        # Dark header bar
        draw.rectangle([0, 0, W, 52], fill=(bg[0] + 8, bg[1] + 8, bg[2] + 12))
        # URL bar mockup
        draw.rounded_rectangle([90, 14, 680, 38], radius=4, fill=(20, 20, 28))
        draw.text((100, 18), "https://jobs.example.com/apply", fill=(140, 140, 160), font=None)

        # Window dots
        for i, col in enumerate([(220, 80, 80), (220, 180, 60), (80, 200, 80)]):
            draw.ellipse([12 + i * 22, 18, 26 + i * 22, 32], fill=col)

        # Main content area
        draw.rectangle([60, 80, W - 60, H - 60], fill=(18, 18, 26), outline=(40, 40, 60), width=1)

        # Form mockup
        draw.text((90, 110), "Senior Software Engineer @ TechCorp", fill=(230, 230, 240), font=None)
        draw.text((90, 134), "Remote · Full-time", fill=(100, 100, 130), font=None)

        # Form fields
        field_y = 175
        for label, val_alpha in [("Full Name", 0.9), ("Email Address", 0.9), ("Phone", 0.85), ("LinkedIn", 0.7)]:
            draw.rectangle([90, field_y, 500, field_y + 18], fill=(25, 25, 36), outline=(50, 50, 80), width=1)
            draw.text((90, field_y - 14), label, fill=(90, 90, 120), font=None)
            field_y += 56

        # Progress bar
        bar_w = W - 160
        done = int(bar_w * step_num / total)
        draw.rectangle([80, H - 44, 80 + bar_w, H - 32], fill=(25, 25, 40), outline=(40, 40, 70), width=1)
        draw.rectangle([80, H - 44, 80 + done, H - 32], fill=(120, 80, 240))

        # Step label
        draw.text((80, H - 28), f"Step {step_num}/{total}: {step_label}", fill=(150, 130, 200), font=None)

        import io
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
    except Exception:
        return _fallback_png(bg)


def _fallback_png(bg: tuple) -> bytes:
    """Minimal solid-color PNG if PIL unavailable."""
    W, H = 4, 4
    r, g, b = bg

    def _chunk(name: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(name + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", crc)

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = _chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
    row = bytes([0] + [r, g, b] * W)
    idat = _chunk(b"IDAT", zlib.compress(row * H))
    iend = _chunk(b"IEND", b"")
    return sig + ihdr + idat + iend


def _write_screenshot(app_id: str, name: str, png: bytes) -> None:
    d = SCREENSHOT_DIR / app_id
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{name}.png").write_bytes(png)
    index_path = d / "index.json"
    existing: list = json.loads(index_path.read_text()) if index_path.exists() else []
    if name not in existing:
        existing.append(name)
    index_path.write_text(json.dumps(existing))


async def _run_simulation(application_id: str) -> None:
    """Async background task — no Celery, runs inside the FastAPI event loop."""
    from backend.db.session import AsyncSessionFactory
    from backend.repositories.application import ApplicationRepository

    total = len(_SIM_STEPS)
    for i, (name, label, bg) in enumerate(_SIM_STEPS, start=1):
        await asyncio.sleep(3)
        png = await asyncio.to_thread(_render_sim_screenshot, label, i, total, bg)
        await asyncio.to_thread(_write_screenshot, application_id, name, png)

        async with AsyncSessionFactory() as session:
            async with session.begin():
                repo = ApplicationRepository(session)
                app = await repo.get(uuid.UUID(application_id))
                if app is None:
                    return
                if app.status.value == "saved":
                    # Was cancelled
                    return
                await repo.update(app, {"notes": f"[Simulation] Step {i}/{total}: {label} [task:sim-{application_id}]"})

    # Final: mark applied
    await asyncio.sleep(1)
    async with AsyncSessionFactory() as session:
        async with session.begin():
            repo = ApplicationRepository(session)
            app = await repo.get(uuid.UUID(application_id))
            if app and app.status.value != "saved":
                from backend.models.application import ApplicationStatus as AS
                await repo.update(app, {
                    "status": AS.APPLIED,
                    "notes": "[Simulation] Application submitted successfully! (simulated run)",
                })


@router.post("/{application_id}/auto-apply/simulate", response_model=AutoApplyResponse)
async def simulate_auto_apply(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    app_service: ApplicationService = Depends(get_application_service),
) -> AutoApplyResponse:
    """Simulate the auto-apply flow without running Playwright. For testing only."""
    app = await app_service.get(application_id, current_user.id)

    # Clear old screenshots for this application
    sim_dir = SCREENSHOT_DIR / str(application_id)
    if sim_dir.exists():
        import shutil
        shutil.rmtree(sim_dir)

    updated = await app_service.update(
        application_id,
        current_user.id,
        ApplicationUpdate(
            status=ApplicationStatus.APPLYING,
            notes=f"[Simulation] Starting… [task:sim-{application_id}]",
        ),
    )

    asyncio.create_task(_run_simulation(str(application_id)))

    return AutoApplyResponse(
        status="started",
        missing_fields=[],
        application=ApplicationResponse.model_validate(updated),
    )
