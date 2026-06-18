"""Playwright-based Internshala job scraper."""
import logging
import re
from typing import Optional
from urllib.parse import quote_plus

from backend.models.job import JobSource
from backend.schemas.job import JobCreate
from backend.scraper.adaptive import _random_ua

logger = logging.getLogger(__name__)


def scrape_internshala(
    query: str,
    location: Optional[str] = None,
    results_wanted: int = 20,
) -> list[JobCreate]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        logger.warning("Playwright not installed; cannot scrape Internshala")
        return []

    slug = quote_plus(query.lower().replace(" ", "-"))
    url = (
        f"https://internshala.com/jobs/{slug}-jobs-in-{quote_plus(location.lower().replace(' ', '-'))}/"
        if location else
        f"https://internshala.com/jobs/keywords/{slug}"
    )

    jobs: list[JobCreate] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage",
                  "--disable-blink-features=AutomationControlled"],
        )
        try:
            ctx = browser.new_context(
                user_agent=_random_ua(),
                viewport={"width": 1366, "height": 768},
                locale="en-US",
            )

            try:
                from playwright_stealth import stealth as apply_stealth
                apply_stealth(ctx)
            except Exception:
                pass

            page = ctx.new_page()
            page.add_init_script(
                "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});"
                "window.chrome={runtime:{}};"
            )

            try:
                page.goto(url, wait_until="domcontentloaded", timeout=30000)
                page.wait_for_selector(
                    ".individual_internship,[id^='internship_'],.internship-listing-card,.job-internship-card",
                    timeout=15000,
                )
            except Exception:
                page.wait_for_timeout(5000)

            cards = []
            for sel in [
                ".individual_internship", "[id^='internship_']",
                ".internship-listing-card", ".job-internship-card",
            ]:
                cards = page.query_selector_all(sel)
                if cards:
                    break

            logger.info("Internshala: found %d cards for '%s'", len(cards), query)

            for card in cards[:results_wanted]:
                try:
                    title = _text(card, [
                        ".profile", "h3.job-internship-name", ".job-title",
                        "a.job-title-href", "[class*='profile']",
                    ])
                    company = _text(card, [
                        ".company_name", ".company-name", "[class*='company']",
                        ".heading_4_5", "a[class*='company']",
                    ])
                    if not title or not company:
                        continue

                    location_text = _text(card, [
                        ".location_link", ".location", "[class*='location']",
                        "span[class*='loc']",
                    ])
                    stipend = _text(card, [".stipend", "[class*='stipend']", ".salary"])
                    description = _text(card, [
                        ".internship_other_details_container",
                        ".job-internship-description",
                        "[class*='description']",
                    ])

                    link_el = card.query_selector(
                        "a.job-title-href,a[href*='/job-detail/'],h3 a,.profile a"
                    )
                    href = link_el.get_attribute("href") if link_el else None
                    if href and href.startswith("/"):
                        href = f"https://internshala.com{href}"

                    sal_min, sal_max = _parse_stipend(stipend)

                    jobs.append(JobCreate(
                        title=title[:200],
                        company=company[:200],
                        location=location_text[:200] if location_text else None,
                        description=description[:1000] if description else None,
                        source=JobSource.OTHER,
                        source_url=href,
                        source_id=None,
                        is_remote="remote" in (location_text or "").lower()
                            or "work from home" in (location_text or "").lower(),
                        salary_min=sal_min,
                        salary_max=sal_max,
                        salary_currency="INR",
                        skills_required=None,
                        raw_data={"scraped_from": "internshala"},
                    ))
                except Exception:
                    continue
        finally:
            browser.close()

    logger.info("Internshala scrape complete: %d jobs for '%s'", len(jobs), query)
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


def _parse_stipend(text: Optional[str]) -> tuple[Optional[int], Optional[int]]:
    if not text:
        return None, None
    nums = re.findall(r"[\d]+", text.replace(",", ""))
    if len(nums) >= 2:
        try:
            return int(nums[0]), int(nums[1])
        except Exception:
            pass
    if len(nums) == 1:
        try:
            v = int(nums[0])
            return v, v
        except Exception:
            pass
    return None, None
