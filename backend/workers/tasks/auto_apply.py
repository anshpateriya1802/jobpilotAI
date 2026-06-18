"""Background Playwright task for auto-applying to jobs."""
import asyncio
import base64
import json
import uuid
from pathlib import Path
from typing import Optional

from backend.workers.celery_app import celery_app
from backend.core.logging import get_logger

logger = get_logger(__name__)

SCREENSHOT_DIR = Path("/tmp/jobpilot_screenshots")
SCREENSHOT_DIR.mkdir(exist_ok=True)


def _get_screenshot_path(application_id: str) -> Path:
    d = SCREENSHOT_DIR / application_id
    d.mkdir(exist_ok=True)
    return d


@celery_app.task(
    name="backend.workers.tasks.auto_apply.auto_apply_job",
    bind=True,
    max_retries=1,
)
def auto_apply_job(
    self,
    application_id: str,
    job_url: str,
    user_profile: dict,
) -> dict:
    """Run Playwright to apply to a job. Updates application status when done."""
    try:
        result = asyncio.run(_run_apply(application_id, job_url, user_profile))
        _update_application_status(application_id, result["status"], result["notes"])
        return result
    except Exception as exc:
        logger.error("Auto-apply failed", error=str(exc), application_id=application_id)
        _update_application_status(application_id, "failed", f"Error: {exc}")
        return {"status": "failed", "notes": str(exc)}


def _update_application_status(application_id: str, status: str, notes: str) -> None:
    """Sync DB update called from Celery worker."""
    async def _update():
        from backend.db.session import AsyncSessionFactory
        from backend.repositories.application import ApplicationRepository
        from backend.models.application import ApplicationStatus

        status_map = {
            "applied": ApplicationStatus.APPLIED,
            "failed": ApplicationStatus.SAVED,
        }
        app_status = status_map.get(status, ApplicationStatus.SAVED)

        async with AsyncSessionFactory() as session:
            async with session.begin():
                repo = ApplicationRepository(session)
                app = await repo.get(uuid.UUID(application_id))
                if app:
                    await repo.update(app, {"status": app_status, "notes": notes})

    asyncio.run(_update())


async def _run_apply(application_id: str, job_url: str, user_profile: dict) -> dict:
    from playwright.async_api import async_playwright

    screenshot_dir = _get_screenshot_path(application_id)
    steps: list[str] = []

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
        )
        page = await context.new_page()

        try:
            steps.append(f"Opening {job_url}")
            await page.goto(job_url, wait_until="domcontentloaded", timeout=30000)
            await _screenshot(page, screenshot_dir, "01_opened")

            # Detect platform
            if "linkedin.com" in job_url:
                result = await _apply_linkedin(page, user_profile, screenshot_dir, steps)
            elif "indeed.com" in job_url:
                result = await _apply_indeed(page, user_profile, screenshot_dir, steps)
            elif "lever.co" in job_url:
                result = await _apply_lever(page, user_profile, screenshot_dir, steps)
            elif "greenhouse.io" in job_url or "boards.greenhouse" in job_url:
                result = await _apply_greenhouse(page, user_profile, screenshot_dir, steps)
            else:
                result = await _apply_generic(page, user_profile, screenshot_dir, steps)

            return result
        except Exception as exc:
            steps.append(f"Error: {exc}")
            await _screenshot(page, screenshot_dir, "error")
            return {"status": "failed", "notes": "\n".join(steps)}
        finally:
            await browser.close()


async def _screenshot(page, directory: Path, name: str) -> None:
    try:
        path = directory / f"{name}.png"
        await page.screenshot(path=str(path), full_page=False)
        # Write index of screenshots
        index_path = directory / "index.json"
        existing = json.loads(index_path.read_text()) if index_path.exists() else []
        existing.append(name)
        index_path.write_text(json.dumps(existing))
    except Exception:
        pass


async def _fill_common_fields(page, user_profile: dict) -> None:
    """Best-effort fill common form fields."""
    full_name = user_profile.get("full_name") or ""
    first, *rest = full_name.split() if full_name else ["", ""]
    last = " ".join(rest) if rest else ""
    email = user_profile.get("email") or ""
    phone = user_profile.get("phone") or ""

    field_map = {
        'input[name*="first" i], input[placeholder*="first" i]': first,
        'input[name*="last" i], input[placeholder*="last" i]': last,
        'input[name*="email" i], input[type="email"], input[placeholder*="email" i]': email,
        'input[name*="phone" i], input[type="tel"], input[placeholder*="phone" i]': phone,
        'input[name*="name" i][not([name*="first"]):not([name*="last"])], input[placeholder*="full name" i]': full_name,
    }
    for selector, value in field_map.items():
        if not value:
            continue
        try:
            el = await page.query_selector(selector)
            if el:
                await el.clear()
                await el.fill(value)
        except Exception:
            pass


async def _apply_linkedin(page, user_profile: dict, screenshot_dir: Path, steps: list) -> dict:
    steps.append("Detected LinkedIn")

    # Look for Easy Apply button
    easy_apply = await page.query_selector('button:has-text("Easy Apply"), .jobs-apply-button')
    if not easy_apply:
        steps.append("No Easy Apply button found — job may require external application")
        return {"status": "failed", "notes": "\n".join(steps)}

    await easy_apply.click()
    await page.wait_for_timeout(2000)
    await _screenshot(page, screenshot_dir, "02_easy_apply_clicked")
    steps.append("Clicked Easy Apply")

    await _fill_common_fields(page, user_profile)

    # Try to fill phone
    phone_input = await page.query_selector('input[id*="phone"], input[name*="phone"]')
    if phone_input and user_profile.get("phone"):
        await phone_input.fill(user_profile["phone"])

    # Resume: if resume_url provided, LinkedIn Easy Apply may use existing resume
    # Multi-step: click Next until Submit
    for step in range(6):
        await _screenshot(page, screenshot_dir, f"03_step_{step}")
        next_btn = await page.query_selector('button:has-text("Next"), button:has-text("Review")')
        submit_btn = await page.query_selector('button:has-text("Submit application")')
        if submit_btn:
            await submit_btn.click()
            await page.wait_for_timeout(2000)
            await _screenshot(page, screenshot_dir, "04_submitted")
            steps.append("Submitted LinkedIn Easy Apply")
            return {"status": "applied", "notes": "\n".join(steps)}
        elif next_btn:
            await next_btn.click()
            await page.wait_for_timeout(1500)
        else:
            break

    steps.append("Could not complete Easy Apply flow")
    return {"status": "failed", "notes": "\n".join(steps)}


async def _apply_indeed(page, user_profile: dict, screenshot_dir: Path, steps: list) -> dict:
    steps.append("Detected Indeed")

    apply_btn = await page.query_selector('button:has-text("Apply now"), a:has-text("Apply now"), button:has-text("Apply")')
    if not apply_btn:
        steps.append("No Apply button found")
        return {"status": "failed", "notes": "\n".join(steps)}

    await apply_btn.click()
    await page.wait_for_timeout(2000)
    await _screenshot(page, screenshot_dir, "02_apply_clicked")
    steps.append("Clicked Apply on Indeed")

    await _fill_common_fields(page, user_profile)
    await _screenshot(page, screenshot_dir, "03_filled")
    steps.append("Filled contact info")

    return {"status": "applied", "notes": "\n".join(steps)}


async def _apply_lever(page, user_profile: dict, screenshot_dir: Path, steps: list) -> dict:
    steps.append("Detected Lever ATS")
    await _fill_common_fields(page, user_profile)

    linkedin = user_profile.get("linkedin_url") or ""
    if linkedin:
        try:
            el = await page.query_selector('input[name*="linkedin" i], input[placeholder*="linkedin" i]')
            if el:
                await el.fill(linkedin)
        except Exception:
            pass

    await _screenshot(page, screenshot_dir, "02_filled")
    submit = await page.query_selector('button[type="submit"], input[type="submit"]')
    if submit:
        await submit.click()
        await page.wait_for_timeout(2000)
        await _screenshot(page, screenshot_dir, "03_submitted")
        steps.append("Submitted Lever form")
        return {"status": "applied", "notes": "\n".join(steps)}

    steps.append("Could not find submit button on Lever")
    return {"status": "failed", "notes": "\n".join(steps)}


async def _apply_greenhouse(page, user_profile: dict, screenshot_dir: Path, steps: list) -> dict:
    steps.append("Detected Greenhouse ATS")
    await _fill_common_fields(page, user_profile)
    await _screenshot(page, screenshot_dir, "02_filled")

    submit = await page.query_selector('#submit_app, button[type="submit"]')
    if submit:
        await submit.click()
        await page.wait_for_timeout(2000)
        await _screenshot(page, screenshot_dir, "03_submitted")
        steps.append("Submitted Greenhouse form")
        return {"status": "applied", "notes": "\n".join(steps)}

    steps.append("Could not find submit on Greenhouse")
    return {"status": "failed", "notes": "\n".join(steps)}


async def _apply_generic(page, user_profile: dict, screenshot_dir: Path, steps: list) -> dict:
    steps.append("Generic application page")
    await _fill_common_fields(page, user_profile)
    await _screenshot(page, screenshot_dir, "02_filled")

    submit = await page.query_selector(
        'button[type="submit"]:has-text("Apply"), button:has-text("Submit"), '
        'input[type="submit"][value*="Apply" i]'
    )
    if submit:
        await submit.click()
        await page.wait_for_timeout(2000)
        await _screenshot(page, screenshot_dir, "03_submitted")
        steps.append("Clicked submit button")
        return {"status": "applied", "notes": "\n".join(steps)}

    steps.append("Could not find apply/submit button — manual action required")
    return {"status": "failed", "notes": "\n".join(steps)}
