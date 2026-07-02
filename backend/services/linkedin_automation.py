"""
LinkedIn automation — requests-based (no Playwright for search).

People search uses LinkedIn's internal Voyager API via requests:
- No browser → no bot detection → no redirect loops
- li_at cookie → JSESSIONID auto-extracted → Voyager API accessible

Playwright only used for send_connection_request (needs real browser to click UI).

Cookie validity: GET /feed/ without redirects → 200 = valid, 302 = expired.
"""
from __future__ import annotations

import logging
import re
from typing import Optional
from urllib.parse import quote_plus, urlencode

import requests as _requests

logger = logging.getLogger(__name__)

_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

# ── Cookie validator ──────────────────────────────────────────────────────────

def validate_cookie(li_at: str) -> bool:
    """Return True if li_at is still valid. 200 on /feed/ = valid, 302 = expired."""
    try:
        r = _requests.get(
            "https://www.linkedin.com/feed/",
            cookies={"li_at": li_at},
            headers={"User-Agent": _UA},
            allow_redirects=False,
            timeout=10,
        )
        return r.status_code == 200
    except Exception:
        return False


# ── Requests session + Voyager API ────────────────────────────────────────────

def _make_session(li_at: str) -> Optional[_requests.Session]:
    """
    Build an authenticated requests session.
    Loads /feed/ to extract JSESSIONID (needed as CSRF token for Voyager).
    Returns None if cookie expired.
    """
    session = _requests.Session()
    session.headers.update({"User-Agent": _UA})
    session.cookies.set("li_at", li_at, domain=".linkedin.com")

    # Quick validity check first
    r = session.get("https://www.linkedin.com/feed/", allow_redirects=False, timeout=10)
    if r.status_code != 200:
        logger.warning("li_at cookie expired/invalid (status=%s)", r.status_code)
        return None

    jsessionid = session.cookies.get("JSESSIONID", "")
    csrf = jsessionid.strip('"') if jsessionid else ""

    session.headers.update({
        "Accept": "application/vnd.linkedin.normalized+json+2.1",
        "Accept-Language": "en-US,en;q=0.9",
        "x-restli-protocol-version": "2.0.0",
        "x-li-lang": "en_US",
        "x-li-track": '{"clientVersion":"1.13.1","mpVersion":"1.13.1","osName":"web","timezoneOffset":-5,"timezone":"America/New_York","deviceFormFactor":"DESKTOP","mpName":"voyager-web"}',
        "csrf-token": csrf,
        "Referer": "https://www.linkedin.com/",
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-origin",
    })
    return session


def _get_company_id(session: _requests.Session, company_name: str) -> Optional[str]:
    """Resolve company name → LinkedIn numeric company ID via typeahead."""
    try:
        r = session.get(
            "https://www.linkedin.com/voyager/api/typeahead/hitsV2",
            params={"keywords": company_name, "q": "blended", "type": "COMPANY"},
            timeout=10,
        )
        if r.status_code != 200:
            logger.warning("Typeahead status %s for '%s'", r.status_code, company_name)
            return None
        data = r.json()
        for hit in data.get("elements", []):
            urn = hit.get("objectUrn") or hit.get("urn") or ""
            m = re.search(r"urn:li:company:(\d+)", urn)
            if m:
                logger.info("Company '%s' → ID %s", company_name, m.group(1))
                return m.group(1)
    except Exception:
        logger.exception("_get_company_id failed for '%s'", company_name)
    return None


def _voyager_people_search(
    session: _requests.Session,
    company_id: str,
    keywords: str,
    count: int,
) -> list[dict]:
    """Call Voyager search/blended filtered by company ID and keywords."""
    results = []
    try:
        params = {
            "keywords": keywords,
            "filters": f"List(currentCompany->{company_id},resultType->PEOPLE)",
            "queryContext": "List(spellCorrectionEnabled->true)",
            "count": count,
            "start": 0,
            "q": "all",
            "origin": "FACETED_SEARCH",
        }
        r = session.get(
            "https://www.linkedin.com/voyager/api/search/blended",
            params=params,
            timeout=15,
        )
        logger.info("Voyager search status: %s", r.status_code)
        if r.status_code != 200:
            return []

        data = r.json()
        included = {item.get("entityUrn"): item for item in data.get("included", [])}

        for group in data.get("elements", []):
            for element in group.get("elements", []):
                if element.get("type") != "PROFILE":
                    continue
                try:
                    name = element.get("title", {}).get("text", "")
                    primary = element.get("primarySubtitle", {}).get("text", "")
                    secondary = element.get("secondarySubtitle", {}).get("text", "")
                    nav_url = element.get("navigationUrl", "")
                    if not name or not nav_url:
                        continue
                    profile_url = nav_url.split("?")[0].rstrip("/")
                    results.append({
                        "name": name,
                        "title": primary,
                        "location": secondary,
                        "profile_url": profile_url,
                    })
                except Exception:
                    continue

    except Exception:
        logger.exception("_voyager_people_search failed")
    return results


def _voyager_people_search_v2(
    session: _requests.Session,
    company_id: str,
    keywords: str,
    count: int,
) -> list[dict]:
    """Alternative Voyager endpoint (search/dash/clusters)."""
    results = []
    try:
        params = {
            "decorationId": "com.linkedin.voyager.dash.deco.search.SearchClusterCollection-165",
            "q": "all",
            "query": (
                f"(keywords:{keywords},"
                f"flagshipSearchIntent:SEARCH_SRP,"
                f"filters:List((filter:currentCompany,values:List((value:{company_id}))),"
                f"(filter:resultType,values:List((value:PEOPLE)))),"
                f"queryParameters:(keywords:List({quote_plus(keywords)})))"
            ),
            "count": count,
            "start": 0,
        }
        r = session.get(
            "https://www.linkedin.com/voyager/api/search/dash/clusters",
            params=params,
            timeout=15,
        )
        logger.info("Voyager v2 search status: %s url=%s", r.status_code, r.url[:120])
        if r.status_code != 200:
            return []

        data = r.json()
        for cluster in data.get("elements", []):
            for item in cluster.get("items", {}).get("elements", []):
                try:
                    entity = item.get("item", {}).get("entityResult", {})
                    if not entity:
                        continue
                    name = entity.get("title", {}).get("text", "")
                    subtitle = entity.get("primarySubtitle", {}).get("text", "")
                    location = entity.get("secondarySubtitle", {}).get("text", "")
                    nav_url = entity.get("navigationUrl", "")
                    if name and nav_url:
                        results.append({
                            "name": name,
                            "title": subtitle,
                            "location": location,
                            "profile_url": nav_url.split("?")[0].rstrip("/"),
                        })
                except Exception:
                    continue
    except Exception:
        logger.exception("_voyager_people_search_v2 failed")
    return results


# ── Main people search ────────────────────────────────────────────────────────

def search_people(
    li_at: str,
    company: str,
    keywords: str = "HR recruiter talent acquisition hiring",
    max_results: int = 20,
) -> list[dict]:
    """
    Search LinkedIn people at `company` via Voyager API (no browser needed).
    Returns [] with logged error if cookie expired.
    """
    session = _make_session(li_at)
    if session is None:
        logger.error("Cookie expired — cannot search people")
        raise RuntimeError("li_at cookie expired. Re-copy it from LinkedIn browser DevTools.")

    company_id = _get_company_id(session, company)
    if not company_id:
        logger.warning("Could not resolve company ID for '%s'", company)
        # Try with company name directly in keywords as fallback
        company_id = None

    results: list[dict] = []

    if company_id:
        # Try primary Voyager endpoint
        results = _voyager_people_search(session, company_id, keywords, max_results)
        logger.info("Voyager v1 returned %d results", len(results))

        # Try v2 endpoint if v1 empty
        if not results:
            results = _voyager_people_search_v2(session, company_id, keywords, max_results)
            logger.info("Voyager v2 returned %d results", len(results))

    if not results:
        # Fallback: keyword search without company filter
        logger.info("Falling back to keyword-only search for '%s'", company)
        results = _keyword_fallback_search(session, company, keywords, max_results)

    # Inject company name into results
    company_linkedin_url = None
    if company_id:
        company_linkedin_url = f"https://www.linkedin.com/search/results/companies/?keywords={quote_plus(company)}"

    return [
        {
            "name": r["name"],
            "title": r.get("title", ""),
            "company": company,
            "company_linkedin_url": company_linkedin_url,
            "profile_url": r["profile_url"],
            "location": r.get("location", ""),
        }
        for r in results
        if r.get("name") and r.get("profile_url")
    ]


def _keyword_fallback_search(
    session: _requests.Session,
    company: str,
    keywords: str,
    count: int,
) -> list[dict]:
    """Last resort: people search with company name in keywords."""
    try:
        params = {
            "keywords": f"{keywords} {company}",
            "filters": "List(resultType->PEOPLE)",
            "count": count,
            "start": 0,
            "q": "all",
            "origin": "FACETED_SEARCH",
        }
        r = session.get(
            "https://www.linkedin.com/voyager/api/search/blended",
            params=params,
            timeout=15,
        )
        logger.info("Keyword fallback search status: %s", r.status_code)
        if r.status_code != 200:
            return []
        data = r.json()
        results = []
        for group in data.get("elements", []):
            for element in group.get("elements", []):
                if element.get("type") != "PROFILE":
                    continue
                name = element.get("title", {}).get("text", "")
                nav_url = element.get("navigationUrl", "")
                if name and nav_url:
                    results.append({
                        "name": name,
                        "title": element.get("primarySubtitle", {}).get("text", ""),
                        "location": element.get("secondarySubtitle", {}).get("text", ""),
                        "profile_url": nav_url.split("?")[0].rstrip("/"),
                    })
        return results
    except Exception:
        logger.exception("_keyword_fallback_search failed")
        return []


# ── Profile details (requests-based) ─────────────────────────────────────────

def scrape_profile_details(li_at: str, profile_url: str) -> dict:
    """Fetch profile contact info via Voyager API."""
    session = _make_session(li_at)
    if not session:
        return {}

    details: dict = {}
    try:
        # Extract username from profile URL
        m = re.search(r"/in/([^/?#]+)", profile_url)
        if not m:
            return {}
        username = m.group(1)

        # Get profile via Voyager
        r = session.get(
            f"https://www.linkedin.com/voyager/api/identity/dash/profiles",
            params={
                "q": "memberIdentity",
                "memberIdentity": username,
                "decorationId": "com.linkedin.voyager.dash.deco.identity.profile.FullProfileWithEntities-91",
            },
            timeout=15,
        )
        if r.status_code == 200:
            data = r.json()
            elements = data.get("elements", [])
            if elements:
                profile = elements[0]
                details["location"] = profile.get("geoLocationName") or profile.get("locationName") or ""
                summary = profile.get("summary") or ""
                if summary:
                    details["about"] = summary[:500]

        # Contact info
        r2 = session.get(
            f"https://www.linkedin.com/voyager/api/identity/profiles/{username}/profileContactInfo",
            timeout=10,
        )
        if r2.status_code == 200:
            cdata = r2.json()
            emails = cdata.get("emailAddress") or cdata.get("emails") or []
            if isinstance(emails, str):
                details["email"] = emails
            elif isinstance(emails, list) and emails:
                details["email"] = emails[0] if isinstance(emails[0], str) else emails[0].get("emailAddress", "")
            phones = cdata.get("phoneNumbers") or []
            if phones:
                details["phone"] = phones[0].get("number", "") if isinstance(phones[0], dict) else str(phones[0])

    except Exception:
        logger.exception("scrape_profile_details failed for %s", profile_url)

    return {k: v for k, v in details.items() if v}


# ── Connection request (Playwright — needs real browser to click UI) ──────────

def send_connection_request(li_at: str, profile_url: str, message: str) -> dict:
    """Send LinkedIn connection request via Playwright browser."""
    if len(message) > 300:
        message = message[:297] + "..."

    # Quick cookie check first
    if not validate_cookie(li_at):
        return {"success": False, "error": "li_at cookie expired — re-copy from LinkedIn browser DevTools (F12 → Application → Cookies)"}

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return {"success": False, "error": "Playwright not installed"}

    def _make_context(playwright, cookie):
        browser = playwright.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-blink-features=AutomationControlled"],
        )
        ctx = browser.new_context(
            user_agent=_UA,
            viewport={"width": 1440, "height": 900},
            ignore_https_errors=True,
        )
        ctx.add_cookies([{"name": "li_at", "value": cookie, "domain": ".linkedin.com", "path": "/", "secure": True}])
        try:
            from playwright_stealth import stealth
            stealth(ctx)
        except Exception:
            pass
        return browser, ctx

    with sync_playwright() as p:
        browser, ctx = _make_context(p, li_at)
        try:
            page = ctx.new_page()
            page.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")

            clean_url = profile_url.split("?")[0].rstrip("/")
            try:
                page.goto(clean_url, wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(2500)
            except Exception as e:
                err = str(e)
                if "ERR_TOO_MANY_REDIRECTS" in err:
                    return {"success": False, "error": "Cookie may be rate-limited on this browser session. Wait a few minutes."}
                return {"success": False, "error": f"Navigation failed: {err[:200]}"}

            url = page.url
            if any(k in url for k in ("login", "authwall", "checkpoint")):
                return {"success": False, "error": "Cookie expired — re-copy li_at from LinkedIn DevTools"}

            connected = _try_connect(page, message) or _try_more_connect(page, message)
            if connected:
                return {"success": True, "error": None}
            return {"success": False, "error": "Connect button not found — may already be connected or profile restricted"}
        except Exception as e:
            return {"success": False, "error": str(e)[:300]}
        finally:
            browser.close()


def _try_connect(page, message: str) -> bool:
    for sel in ["button[aria-label^='Connect']", "button[aria-label^='Invite']",
                ".pvs-profile-actions button:has-text('Connect')", "button:has-text('Connect')"]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                btn.click()
                page.wait_for_timeout(1500)
                return _fill_and_send(page, message)
        except Exception:
            continue
    return False


def _try_more_connect(page, message: str) -> bool:
    for sel in ["button[aria-label='More actions']", "button:has-text('More')"]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                btn.click()
                page.wait_for_timeout(1000)
                break
        except Exception:
            continue
    for sel in ["div[aria-label^='Connect']", "span:has-text('Connect')", ".artdeco-dropdown__item:has-text('Connect')"]:
        try:
            item = page.query_selector(sel)
            if item and item.is_visible():
                item.click()
                page.wait_for_timeout(1500)
                return _fill_and_send(page, message)
        except Exception:
            continue
    return False


def _fill_and_send(page, message: str) -> bool:
    for sel in ["button[aria-label='Add a note']", "button:has-text('Add a note')"]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                btn.click()
                page.wait_for_timeout(800)
                break
        except Exception:
            continue
    for sel in ["textarea[name='message']", "textarea#custom-message", "textarea"]:
        try:
            ta = page.query_selector(sel)
            if ta and ta.is_visible():
                ta.fill("")
                ta.type(message, delay=25)
                page.wait_for_timeout(500)
                break
        except Exception:
            continue
    for sel in ["button[aria-label='Send invitation']", "button[aria-label='Send now']",
                "button:has-text('Send')", ".artdeco-modal__actionbar button.artdeco-button--primary"]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                btn.click()
                page.wait_for_timeout(1500)
                return True
        except Exception:
            continue
    return False


# ── Message generator ─────────────────────────────────────────────────────────

def generate_message(
    recipient_first_name: str,
    company: str,
    role: str,
    sender_name: str,
    sender_headline: str,
    template: Optional[str] = None,
) -> str:
    if template:
        return (
            template
            .replace("{name}", recipient_first_name)
            .replace("{company}", company)
            .replace("{role}", role)
            .replace("{sender}", sender_name)
        )[:300]

    hl = (sender_headline or "").strip()
    if len(hl) > 50:
        hl = hl[:47] + "..."

    msg = (
        f"Hi {recipient_first_name}! I'm {sender_name}{', ' + hl if hl else ''}. "
        f"I'm exploring {role} opportunities at {company} and would love to connect. "
        f"Would you be open to referring me or sharing any openings? Thanks!"
    )
    if len(msg) > 300:
        msg = (
            f"Hi {recipient_first_name}! I'm {sender_name}. "
            f"Interested in {role} at {company}. Open to referring me? Thanks!"
        )
    return msg[:300]
