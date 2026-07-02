"""HR Contacts — scrape, store, invite LinkedIn HR people."""
from __future__ import annotations

import asyncio
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.v1.dependencies import get_current_user
from backend.db.dependencies import get_db
from backend.models.hr_contact import ConnectionStatus
from backend.models.user import User
from backend.repositories.hr_contact import HRContactRepository
from backend.schemas.hr_contact import (
    HRContactCreate,
    HRContactListResponse,
    HRContactResponse,
    HRContactUpdate,
)

router = APIRouter(prefix="/hr-contacts", tags=["HR Contacts"])
_executor = ThreadPoolExecutor(max_workers=2)


# ── List / Get / Delete ───────────────────────────────────────────────────────

@router.get("", response_model=HRContactListResponse)
async def list_hr_contacts(
    company: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HRContactListResponse:
    repo = HRContactRepository(db)
    items, total = await repo.list_for_user(current_user.id, company=company, skip=skip, limit=limit)
    return HRContactListResponse(
        items=[HRContactResponse.model_validate(c) for c in items],
        total=total,
    )


@router.get("/{contact_id}", response_model=HRContactResponse)
async def get_hr_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HRContactResponse:
    repo = HRContactRepository(db)
    c = await repo.get_for_user(contact_id, current_user.id)
    if not c:
        raise HTTPException(status_code=404, detail="Contact not found")
    return HRContactResponse.model_validate(c)


@router.patch("/{contact_id}", response_model=HRContactResponse)
async def update_hr_contact(
    contact_id: uuid.UUID,
    body: HRContactUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HRContactResponse:
    repo = HRContactRepository(db)
    c = await repo.get_for_user(contact_id, current_user.id)
    if not c:
        raise HTTPException(status_code=404, detail="Contact not found")
    updated = await repo.update(c, body.model_dump(exclude_none=True))
    return HRContactResponse.model_validate(updated)


@router.delete("/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_hr_contact(
    contact_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    repo = HRContactRepository(db)
    c = await repo.get_for_user(contact_id, current_user.id)
    if not c:
        raise HTTPException(status_code=404, detail="Contact not found")
    await repo.delete(contact_id)


# ── Debug screenshot ──────────────────────────────────────────────────────────

class DebugRequest(BaseModel):
    company: str


@router.post("/debug-screenshot")
async def debug_screenshot(
    req: DebugRequest,
    current_user: User = Depends(get_current_user),
) -> dict:
    """Take a screenshot of what the scraper sees for a company. Returns base64 PNG."""
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected")

    import base64
    from backend.services.linkedin_automation import _make_context, _anti_detect, _warm_up, _guess_slug, _is_logged_in

    def _shoot(cookie: str, company: str) -> dict:
        try:
            from playwright.sync_api import sync_playwright
            slug = _guess_slug(company)
            with sync_playwright() as p:
                browser, ctx = _make_context(p, cookie)
                try:
                    page = ctx.new_page()
                    _anti_detect(page)
                    logged = _warm_up(page)
                    feed_url = page.url

                    company_url = f"https://www.linkedin.com/company/{slug}/people/"
                    page.goto(company_url, wait_until="domcontentloaded", timeout=20000)
                    page.wait_for_timeout(3000)

                    screenshot = page.screenshot(full_page=False)
                    # Count /in/ links found
                    link_count = page.evaluate("""
                        () => document.querySelectorAll('a[href*="/in/"]').length
                    """)
                    page_title = page.title()
                    return {
                        "slug": slug,
                        "feed_logged_in": logged,
                        "feed_url": feed_url,
                        "people_url": page.url,
                        "page_title": page_title,
                        "in_links_found": link_count,
                        "screenshot_b64": base64.b64encode(screenshot).decode(),
                    }
                finally:
                    browser.close()
        except Exception as e:
            return {"error": str(e)}

    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(_executor, _shoot, li_at, req.company)
    return result


class BulkDeleteRequest(BaseModel):
    contact_ids: Optional[list[uuid.UUID]] = None  # None = delete ALL


@router.post("/bulk-delete", status_code=status.HTTP_200_OK)
async def bulk_delete_hr_contacts(
    body: BulkDeleteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Delete specific contacts by ID, or all contacts when contact_ids is None/empty."""
    from sqlalchemy import delete
    from backend.models.hr_contact import HRContact as HRContactModel

    if body.contact_ids:
        stmt = delete(HRContactModel).where(
            HRContactModel.user_id == current_user.id,
            HRContactModel.id.in_(body.contact_ids),
        )
    else:
        stmt = delete(HRContactModel).where(HRContactModel.user_id == current_user.id)

    result = await db.execute(stmt)
    await db.flush()
    return {"deleted": result.rowcount}


# ── Scrape people from LinkedIn company ──────────────────────────────────────

class ScrapeRequest(BaseModel):
    company: str
    keywords: str = "HR recruiter talent acquisition hiring manager"
    max_results: int = 20
    fetch_profile_details: bool = False  # slow — visits each profile


@router.post("/scrape", response_model=HRContactListResponse)
async def scrape_hr_contacts(
    req: ScrapeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HRContactListResponse:
    """Scrape LinkedIn company People tab for HR contacts and save to DB."""
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected — add li_at cookie in Profile page")

    from backend.services.linkedin_automation import search_people, scrape_profile_details

    loop = asyncio.get_running_loop()
    try:
        people: list[dict] = await loop.run_in_executor(
            _executor,
            lambda: search_people(li_at, req.company, req.keywords, req.max_results),
        )
    except RuntimeError as e:
        # Cookie expired — search_people raises RuntimeError with clear message
        raise HTTPException(status_code=401, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"LinkedIn scrape error: {e}")

    if not people:
        raise HTTPException(
            status_code=404,
            detail=(
                f"No people found at '{req.company}'. "
                "Possible causes: (1) company name doesn't match LinkedIn exactly, "
                "(2) li_at cookie expired — re-copy from LinkedIn DevTools (F12 → Application → Cookies → li_at)."
            ),
        )

    repo = HRContactRepository(db)
    saved: list[HRContactResponse] = []

    for person in people:
        extra: dict = {}
        if req.fetch_profile_details and person.get("profile_url"):
            try:
                extra = await loop.run_in_executor(
                    _executor,
                    lambda url=person["profile_url"]: scrape_profile_details(li_at, url),
                )
            except Exception:
                pass

        profile_url = person.get("profile_url")
        existing = None
        if profile_url:
            existing = await repo.get_by_profile_url(current_user.id, profile_url)

        data = {
            "name": person["name"],
            "title": person.get("title") or None,
            "company": person.get("company", req.company),
            "company_linkedin_url": person.get("company_linkedin_url"),
            "profile_url": profile_url,
            "location": extra.get("location") or person.get("location") or None,
            "about": extra.get("about"),
            "email": extra.get("email"),
            "phone": extra.get("phone"),
        }

        if existing:
            # Update contact info but don't overwrite connection_status / notes
            update_data = {k: v for k, v in data.items() if v is not None}
            contact = await repo.update(existing, update_data)
        else:
            data["user_id"] = current_user.id
            contact = await repo.create(data)

        saved.append(HRContactResponse.model_validate(contact))

    return HRContactListResponse(items=saved, total=len(saved))


# ── Send connection request ───────────────────────────────────────────────────

class InviteRequest(BaseModel):
    message: Optional[str] = None
    role: str = "software engineer"


@router.post("/{contact_id}/invite", response_model=HRContactResponse)
async def send_invite(
    contact_id: uuid.UUID,
    req: InviteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HRContactResponse:
    """Send LinkedIn connection request to an HR contact."""
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected")

    repo = HRContactRepository(db)
    contact = await repo.get_for_user(contact_id, current_user.id)
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    if not contact.profile_url:
        raise HTTPException(status_code=400, detail="Contact has no LinkedIn profile URL")

    from backend.services.linkedin_automation import generate_message, send_connection_request

    first_name = contact.name.split()[0] if contact.name else "there"
    user_template = getattr(current_user, "linkedin_note_template", None)
    message = req.message or generate_message(
        recipient_first_name=first_name,
        company=contact.company,
        role=req.role,
        sender_name=getattr(current_user, "full_name", "") or "a job seeker",
        sender_headline=getattr(current_user, "headline", "") or "professional",
        template=user_template,
    )

    loop = asyncio.get_running_loop()
    result: dict = await loop.run_in_executor(
        _executor,
        lambda: send_connection_request(li_at, contact.profile_url, message),
    )

    new_status = ConnectionStatus.PENDING if result["success"] else contact.connection_status
    updated = await repo.update(contact, {
        "connection_status": new_status,
        "invite_message": message,
    })

    if not result["success"]:
        raise HTTPException(status_code=422, detail=result.get("error", "Failed to send invite"))

    return HRContactResponse.model_validate(updated)


# ── Bulk invite ───────────────────────────────────────────────────────────────

class BulkInviteRequest(BaseModel):
    contact_ids: list[uuid.UUID]
    role: str = "software engineer"
    message: Optional[str] = None


class BulkInviteResult(BaseModel):
    sent: int
    failed: int
    errors: list[str]


@router.post("/bulk-invite", response_model=BulkInviteResult)
async def bulk_invite(
    req: BulkInviteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> BulkInviteResult:
    """Send connection requests to multiple HR contacts (sequential, throttled)."""
    li_at = getattr(current_user, "linkedin_li_at", None)
    if not li_at:
        raise HTTPException(status_code=400, detail="LinkedIn session not connected")

    from backend.services.linkedin_automation import generate_message, send_connection_request

    repo = HRContactRepository(db)
    sent = 0
    failed = 0
    errors: list[str] = []

    for cid in req.contact_ids:
        contact = await repo.get_for_user(cid, current_user.id)
        if not contact or not contact.profile_url:
            failed += 1
            errors.append(f"{cid}: no profile URL")
            continue

        first_name = contact.name.split()[0] if contact.name else "there"
        user_template = getattr(current_user, "linkedin_note_template", None)
        message = req.message or generate_message(
            recipient_first_name=first_name,
            company=contact.company,
            role=req.role,
            sender_name=getattr(current_user, "full_name", "") or "a job seeker",
            sender_headline=getattr(current_user, "headline", "") or "professional",
            template=user_template,
        )

        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            _executor,
            lambda url=contact.profile_url, msg=message: send_connection_request(li_at, url, msg),
        )

        if result["success"]:
            sent += 1
            await repo.update(contact, {
                "connection_status": ConnectionStatus.PENDING,
                "invite_message": message,
            })
        else:
            failed += 1
            errors.append(f"{contact.name}: {result.get('error', 'unknown')}")

        # Throttle — avoid triggering LinkedIn rate limits
        await asyncio.sleep(3)

    return BulkInviteResult(sent=sent, failed=failed, errors=errors)
