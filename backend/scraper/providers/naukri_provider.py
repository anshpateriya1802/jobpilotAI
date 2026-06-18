"""Playwright-based Naukri.com job scraper (runs sync inside thread executor)."""
import re
from typing import Optional
from urllib.parse import quote_plus

from backend.models.job import JobSource
from backend.schemas.job import JobCreate


def scrape_naukri(query: str, location: Optional[str] = None, results_wanted: int = 20) -> list[JobCreate]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return []

    search_term = quote_plus(query.replace(" ", "-").lower())
    loc_term = quote_plus(location.replace(" ", "-").lower()) if location else ""
    if loc_term:
        url = f"https://www.naukri.com/{search_term}-jobs-in-{loc_term}"
    else:
        url = f"https://www.naukri.com/{search_term}-jobs"

    jobs: list[JobCreate] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
        ctx = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/120.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 800},
        )
        page = ctx.new_page()

        try:
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            # Wait for job cards
            page.wait_for_selector(
                "article.jobTuple, .srp-jobtuple-wrapper, [class*='job-tuple'], [data-job-id]",
                timeout=15000,
            )
        except Exception:
            # Fallback: wait a bit and try anyway
            page.wait_for_timeout(4000)

        # Try multiple known Naukri card selectors (they change periodically)
        card_selectors = [
            "article.jobTuple",
            ".srp-jobtuple-wrapper",
            "[class*='jobTuple']",
            "[data-job-id]",
            "article[class*='job']",
        ]
        cards = []
        for sel in card_selectors:
            cards = page.query_selector_all(sel)
            if cards:
                break

        for card in cards[:results_wanted]:
            try:
                title = _text(card, [
                    "a.title", ".title", "[title]", "h2 a", "h3 a",
                    "[class*='title'] a", "[class*='jobTitle']",
                ])
                company = _text(card, [
                    "a.subTitle", ".subTitle", "[class*='company']",
                    "[class*='companyName']", ".comp-name",
                ])
                location_text = _text(card, [
                    ".locWdth", ".location", "[class*='location']",
                    "[class*='loc']", "span[class*='loc']",
                ])
                description = _text(card, [
                    ".job-description", ".job-desc", "[class*='description']",
                    ".jd-desc", "ul.tags-gt",
                ])
                link_el = card.query_selector("a.title, a[href*='/job-listings'], a[class*='title']")
                source_url = link_el.get_attribute("href") if link_el else None
                if source_url and source_url.startswith("/"):
                    source_url = f"https://www.naukri.com{source_url}"

                salary_text = _text(card, ["[class*='salary']", ".salary", "[class*='sal']"])
                sal_min, sal_max = _parse_salary(salary_text)

                # Extract contact emails from description
                emails = re.findall(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", description or "")

                if title and company:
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
                        raw_data={
                            "scraped_from": "naukri.com",
                            "contact_emails": emails,
                        } if emails else {"scraped_from": "naukri.com"},
                    ))
            except Exception:
                continue

        browser.close()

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
    nums = re.findall(r"[\d.]+", text.replace(",", ""))
    if len(nums) >= 2:
        try:
            # Naukri shows in LPA (lakhs per annum) — convert to annual INR
            lo = int(float(nums[0]) * 100_000)
            hi = int(float(nums[1]) * 100_000)
            return lo, hi
        except Exception:
            pass
    return None, None
