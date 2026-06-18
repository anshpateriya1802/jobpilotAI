"""Naukri.com job scraper using Playwright with stealth evasion."""
import logging
import re
from typing import Optional

from backend.models.job import JobSource
from backend.schemas.job import JobCreate
from backend.scraper.adaptive import _random_ua

logger = logging.getLogger(__name__)


def scrape_naukri(
    query: str,
    location: Optional[str] = None,
    results_wanted: int = 20,
) -> list[JobCreate]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        logger.warning("Playwright not installed; cannot scrape Naukri")
        return []

    slug = query.strip().lower().replace(" ", "-")
    url = (
        f"https://www.naukri.com/{slug}-jobs-in-{location.strip().lower().replace(' ', '-')}"
        if location else
        f"https://www.naukri.com/{slug}-jobs"
    )

    jobs: list[JobCreate] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--disable-blink-features=AutomationControlled",
            ],
        )
        try:
            ctx = browser.new_context(
                user_agent=_random_ua(),
                viewport={"width": 1366, "height": 768},
                locale="en-US",
                java_script_enabled=True,
                extra_http_headers={
                    "accept-language": "en-US,en;q=0.9",
                    "sec-ch-ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
                    "sec-ch-ua-mobile": "?0",
                    "sec-ch-ua-platform": '"Windows"',
                },
            )

            try:
                from playwright_stealth import stealth as apply_stealth
                apply_stealth(ctx)
            except Exception:
                pass

            page = ctx.new_page()
            page.add_init_script(
                "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});"
                "Object.defineProperty(navigator,'plugins',{get:()=>[1,2,3,4,5]});"
                "window.chrome={runtime:{}};"
            )

            try:
                page.goto(url, wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(3000)
                for sel in ["button[data-ga-track='srp|close']", ".modal-close", "[aria-label='Close']"]:
                    try:
                        el = page.query_selector(sel)
                        if el:
                            el.click()
                    except Exception:
                        pass
                page.wait_for_selector(
                    "article.jobTuple,.srp-jobtuple-wrapper,[class*='jobTuple'],[data-job-id],.job-tuple",
                    timeout=12000,
                )
            except Exception:
                page.wait_for_timeout(3000)

            cards = []
            for sel in [
                "article.jobTuple", ".srp-jobtuple-wrapper", "[class*='jobTuple']",
                "[data-job-id]", ".job-tuple", "article[class*='job']",
            ]:
                cards = page.query_selector_all(sel)
                if cards:
                    break

            logger.info("Naukri: found %d cards for '%s'", len(cards), query)

            for card in cards[:results_wanted]:
                try:
                    title = _text(card, [
                        "a.title", ".title a", "a[class*='title']",
                        "h2 a", "h3 a", "[class*='jobTitle'] a", "[class*='designation']",
                    ])
                    company = _text(card, [
                        "a.subTitle", ".subTitle", "a[class*='company']",
                        "[class*='companyName']", ".comp-name", "[class*='orgName']",
                    ])
                    if not title or not company:
                        continue

                    location_text = _text(card, [
                        ".locWdth", "[class*='location']", "[class*='loc'] span", "span[title]",
                    ])
                    description = _text(card, [
                        ".job-description", "[class*='description']",
                        ".jd-desc", "ul.tags-gt", "[class*='jobDesc']",
                    ])
                    link_el = card.query_selector(
                        "a.title,a[class*='title'],a[href*='/job-listings'],h2 a,h3 a"
                    )
                    source_url = link_el.get_attribute("href") if link_el else None
                    if source_url and source_url.startswith("/"):
                        source_url = f"https://www.naukri.com{source_url}"

                    salary_text = _text(card, ["[class*='salary']", ".salary", "[class*='sal']"])
                    sal_min, sal_max = _parse_salary(salary_text)

                    jobs.append(JobCreate(
                        title=title[:200],
                        company=company[:200],
                        location=location_text[:200] if location_text else None,
                        description=description[:1000] if description else None,
                        source=JobSource.OTHER,
                        source_url=source_url,
                        source_id=None,
                        is_remote="remote" in (location_text or "").lower(),
                        salary_min=sal_min,
                        salary_max=sal_max,
                        salary_currency="INR",
                        skills_required=None,
                        raw_data={"scraped_from": "naukri"},
                    ))
                except Exception:
                    continue
        finally:
            browser.close()

    logger.info("Naukri scrape complete: %d jobs for '%s'", len(jobs), query)
    return jobs


def _text(el, selectors: list[str]) -> Optional[str]:
    for sel in selectors:
        try:
            node = el.query_selector(sel)
            if node:
                t = node.inner_text().strip()
                if t:
                    return t
        except Exception:
            continue
    return None


def _parse_salary(text: Optional[str]) -> tuple[Optional[int], Optional[int]]:
    if not text:
        return None, None
    if "not" in text.lower() or "disclose" in text.lower():
        return None, None
    nums = re.findall(r"[\d]+(?:\.\d+)?", text.replace(",", ""))
    multiplier = 100_000 if "lac" in text.lower() or "lpa" in text.lower() else 1
    if len(nums) >= 2:
        try:
            return int(float(nums[0]) * multiplier), int(float(nums[1]) * multiplier)
        except Exception:
            pass
    return None, None
