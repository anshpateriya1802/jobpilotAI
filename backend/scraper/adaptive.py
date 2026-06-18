"""
Adaptive scraper: auto-detects best strategy per domain, caches it, upgrades on failure.

Strategy ladder (fastest → most evasive):
  HTTP → PLAYWRIGHT → PLAYWRIGHT_STEALTH → BLOCKED

When a strategy returns 0 jobs, the scraper automatically probes the next tier
and saves the result so future scrapes skip the failing tier.
"""
from __future__ import annotations

import json
import logging
import random
import re
import time
import threading
from enum import Enum
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from backend.models.job import JobSource
from backend.schemas.job import JobCreate

logger = logging.getLogger(__name__)

# ── Cache file ────────────────────────────────────────────────────────────────
_CACHE_PATH = Path.home() / ".jobpilot" / "scraper_strategy_cache.json"
_cache_lock = threading.Lock()


def _load_cache() -> dict[str, str]:
    try:
        _CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        if _CACHE_PATH.exists():
            return json.loads(_CACHE_PATH.read_text())
    except Exception:
        pass
    return {}


def _save_cache(cache: dict[str, str]) -> None:
    try:
        _CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        _CACHE_PATH.write_text(json.dumps(cache, indent=2))
    except Exception:
        pass


_strategy_cache: dict[str, str] = _load_cache()

# ── Strategy enum ─────────────────────────────────────────────────────────────

class Strategy(str, Enum):
    HTTP              = "http"
    PLAYWRIGHT        = "playwright"
    PLAYWRIGHT_STEALTH = "playwright_stealth"
    BLOCKED           = "blocked"


_LADDER = [Strategy.HTTP, Strategy.PLAYWRIGHT, Strategy.PLAYWRIGHT_STEALTH]

# ── Block / CAPTCHA detection ─────────────────────────────────────────────────
_BLOCK_PATTERNS = re.compile(
    r"captcha|recaptcha|are you a robot|verify you.re not|cf[-_]challenge|"
    r"access denied|ddos protection|bot detection|enable javascript to continue|"
    r"please enable cookies|checking your browser|just a moment|"
    r"403 forbidden|429 too many",
    re.I,
)

_USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0",
]


def _random_ua() -> str:
    return random.choice(_USER_AGENTS)


def _domain(url: str) -> str:
    return urlparse(url).netloc.lower().lstrip("www.")


def _is_blocked(text: str) -> bool:
    return bool(_BLOCK_PATTERNS.search(text[:4000]))


def _has_job_content(text: str) -> bool:
    """Heuristic: page likely contains job listings."""
    hits = len(re.findall(
        r"\b(?:apply|job|position|role|career|salary|experience|company|hiring|"
        r"requirement|qualification|vacancy|opening)\b",
        text, re.I,
    ))
    return hits >= 5


# ── HTTP probe ────────────────────────────────────────────────────────────────

def _probe_http(url: str) -> bool:
    try:
        import httpx
        r = httpx.get(
            url, timeout=12,
            headers={"User-Agent": _random_ua(), "Accept-Language": "en-US,en;q=0.9"},
            follow_redirects=True,
        )
        if r.status_code not in (200, 201):
            return False
        text = r.text
        return not _is_blocked(text) and _has_job_content(text)
    except Exception:
        return False


# ── Playwright probe ──────────────────────────────────────────────────────────

def _probe_playwright(url: str, stealth: bool = False) -> bool:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return False

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage",
                      "--disable-blink-features=AutomationControlled"],
            )
            ctx = browser.new_context(
                user_agent=_random_ua(),
                viewport={"width": 1366, "height": 768},
                locale="en-US",
            )
            if stealth:
                try:
                    from playwright_stealth import stealth as apply_stealth
                    apply_stealth(ctx)
                except Exception:
                    pass

            page = ctx.new_page()
            page.add_init_script(
                "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});"
            )

            try:
                page.goto(url, wait_until="domcontentloaded", timeout=25000)
                page.wait_for_timeout(2500)
            except Exception:
                pass

            text = page.content()
            browser.close()
            return not _is_blocked(text) and _has_job_content(text)
    except Exception:
        return False


# ── Strategy detection ────────────────────────────────────────────────────────

def detect_strategy(url: str) -> Strategy:
    """Try each strategy tier and return first that works. Result cached to disk."""
    dom = _domain(url)
    with _cache_lock:
        cached = _strategy_cache.get(dom)
    if cached:
        return Strategy(cached)

    logger.info("Probing scraping strategy for %s", dom)

    if _probe_http(url):
        strategy = Strategy.HTTP
    elif _probe_playwright(url, stealth=False):
        strategy = Strategy.PLAYWRIGHT
    elif _probe_playwright(url, stealth=True):
        strategy = Strategy.PLAYWRIGHT_STEALTH
    else:
        strategy = Strategy.BLOCKED

    logger.info("Strategy for %s → %s", dom, strategy.value)
    with _cache_lock:
        _strategy_cache[dom] = strategy.value
        _save_cache(_strategy_cache)
    return strategy


def invalidate_strategy(url: str) -> None:
    """Remove cached strategy so next scrape re-probes."""
    dom = _domain(url)
    with _cache_lock:
        _strategy_cache.pop(dom, None)
        _save_cache(_strategy_cache)


def get_cached_strategies() -> dict[str, str]:
    with _cache_lock:
        return dict(_strategy_cache)


# ── Generic job extractor ─────────────────────────────────────────────────────
# Used for arbitrary custom URLs (not Naukri/Internshala/jobspy sites).

_JOB_CARD_SELECTORS = [
    "article[class*='job']", "article[class*='listing']",
    "[class*='job-card']", "[class*='job_card']", "[class*='jobCard']",
    "[class*='job-listing']", "[class*='job-item']", "[class*='jobItem']",
    "[class*='result-item']", "[class*='vacancy']", "[class*='posting']",
    "[class*='position']", "li[class*='job']", "div[data-job-id]",
    "[class*='search-result'] li", ".jobs-list li", ".job-list li",
]

_TITLE_SELECTORS = [
    "h1", "h2", "h3", "h4",
    "[class*='title']", "[class*='job-name']", "[class*='position']",
    "[class*='designation']", "a[class*='title']",
]
_COMPANY_SELECTORS = [
    "[class*='company']", "[class*='employer']", "[class*='org']",
    "[class*='hiring']", "span[class*='name']",
]
_LOCATION_SELECTORS = [
    "[class*='location']", "[class*='city']", "[class*='place']",
    "[class*='address']", "span[class*='loc']",
]


def _extract_cards_from_page(page) -> list:
    for sel in _JOB_CARD_SELECTORS:
        try:
            cards = page.query_selector_all(sel)
            if len(cards) >= 2:
                return cards
        except Exception:
            continue
    return []


def _card_text(card, selectors: list[str]) -> Optional[str]:
    for sel in selectors:
        try:
            el = card.query_selector(sel)
            if el:
                t = el.inner_text().strip()
                if t:
                    return t
        except Exception:
            continue
    return None


def _playwright_scrape_generic(
    url: str,
    query: str,
    results_wanted: int,
    stealth: bool = False,
) -> list[JobCreate]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return []

    # Attempt to build a search URL
    from urllib.parse import urlencode, urljoin
    base = url.rstrip("/")
    search_url = f"{base}/jobs?q={query.replace(' ', '+')}&query={query.replace(' ', '+')}"

    jobs: list[JobCreate] = []
    dom = _domain(url)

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
                extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
            )
            if stealth:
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

            # Try search URL first, fall back to base
            for attempt_url in [search_url, base]:
                try:
                    page.goto(attempt_url, wait_until="domcontentloaded", timeout=25000)
                    page.wait_for_timeout(2500)
                    cards = _extract_cards_from_page(page)
                    if cards:
                        break
                except Exception:
                    continue
            else:
                cards = []

            for card in cards[:results_wanted]:
                try:
                    title = _card_text(card, _TITLE_SELECTORS)
                    company = _card_text(card, _COMPANY_SELECTORS) or dom
                    if not title:
                        continue

                    location = _card_text(card, _LOCATION_SELECTORS)
                    link_el = card.query_selector("a[href]")
                    href = link_el.get_attribute("href") if link_el else None
                    if href and not href.startswith("http"):
                        href = urljoin(url, href)

                    jobs.append(JobCreate(
                        title=title[:200],
                        company=company[:200],
                        location=location[:200] if location else None,
                        description=None,
                        source=JobSource.OTHER,
                        source_url=href,
                        source_id=None,
                        is_remote="remote" in (location or "").lower(),
                        salary_min=None,
                        salary_max=None,
                        salary_currency="USD",
                        skills_required=None,
                        raw_data={"scraped_from": dom},
                    ))
                except Exception:
                    continue
        finally:
            browser.close()

    return jobs


def _http_scrape_generic(url: str, query: str, results_wanted: int) -> list[JobCreate]:
    try:
        import httpx
        from bs4 import BeautifulSoup
    except ImportError:
        return []

    dom = _domain(url)
    base = url.rstrip("/")
    search_url = f"{base}/jobs?q={query.replace(' ', '+')}"

    jobs: list[JobCreate] = []
    headers = {"User-Agent": _random_ua(), "Accept-Language": "en-US,en;q=0.9"}

    for attempt_url in [search_url, base]:
        try:
            r = httpx.get(attempt_url, headers=headers, timeout=12, follow_redirects=True)
            if r.status_code != 200 or _is_blocked(r.text):
                continue
            soup = BeautifulSoup(r.text, "html.parser")
            candidates = soup.find_all(["article", "li", "div"], limit=100)
            for el in candidates:
                text = el.get_text(separator=" ", strip=True)
                if len(text) < 40 or len(text) > 3000:
                    continue
                if not re.search(
                    r"\b(?:engineer|developer|designer|manager|analyst|intern|position|role|job)\b",
                    text, re.I,
                ):
                    continue
                lines = [l.strip() for l in text.split("\n") if l.strip()]
                title = lines[0][:120] if lines else "Job Listing"
                link = el.find("a", href=True)
                href = link["href"] if link else None
                if href and not href.startswith("http"):
                    from urllib.parse import urljoin
                    href = urljoin(url, href)
                jobs.append(JobCreate(
                    title=title,
                    company=dom,
                    location=None,
                    description=text[:500],
                    source=JobSource.OTHER,
                    source_url=href,
                    source_id=None,
                    is_remote=False,
                    salary_min=None, salary_max=None, salary_currency="USD",
                    skills_required=None,
                    raw_data={"scraped_from": dom},
                ))
                if len(jobs) >= results_wanted:
                    break
            if jobs:
                break
        except Exception:
            continue

    return jobs


# ── Main adaptive entry point ─────────────────────────────────────────────────

def adaptive_scrape(
    url: str,
    query: str,
    results_wanted: int = 20,
    _retry: bool = True,
) -> list[JobCreate]:
    """
    Scrape `url` for `query` using the best known strategy.
    If 0 results returned, upgrades strategy and retries once.
    """
    strategy = detect_strategy(url)

    if strategy == Strategy.BLOCKED:
        logger.warning("Site %s is marked BLOCKED, skipping", _domain(url))
        return []

    jobs = _run_strategy(strategy, url, query, results_wanted)

    if not jobs and _retry:
        # Strategy may have degraded — probe again from scratch
        logger.info("0 results from %s with %s, re-probing", _domain(url), strategy.value)
        invalidate_strategy(url)
        new_strategy = detect_strategy(url)
        if new_strategy != strategy and new_strategy != Strategy.BLOCKED:
            jobs = _run_strategy(new_strategy, url, query, results_wanted)

    return jobs


def _run_strategy(strategy: Strategy, url: str, query: str, results_wanted: int) -> list[JobCreate]:
    if strategy == Strategy.HTTP:
        return _http_scrape_generic(url, query, results_wanted)
    if strategy == Strategy.PLAYWRIGHT:
        return _playwright_scrape_generic(url, query, results_wanted, stealth=False)
    if strategy == Strategy.PLAYWRIGHT_STEALTH:
        return _playwright_scrape_generic(url, query, results_wanted, stealth=True)
    return []


# ── Background probe (call from async context via executor) ───────────────────

def probe_site_sync(url: str) -> dict:
    """Blocking probe — run in ThreadPoolExecutor from async routes."""
    strategy = detect_strategy(url)
    return {"url": url, "domain": _domain(url), "strategy": strategy.value}
