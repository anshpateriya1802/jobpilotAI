"""
LinkedIn Playwright automation.

Uses the `li_at` session cookie to authenticate — no credential storage needed.
User copies li_at from browser DevTools → Application → Cookies → linkedin.com.

WARNING: Automated connection requests may violate LinkedIn ToS.
Use at low volume. This is a personal-use tool.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Optional
from urllib.parse import quote_plus

logger = logging.getLogger(__name__)

# ── Cookie helpers ────────────────────────────────────────────────────────────

def _li_cookies(li_at: str) -> list[dict]:
    return [
        {"name": "li_at", "value": li_at, "domain": ".linkedin.com",
         "path": "/", "secure": True, "httpOnly": True},
    ]


def _make_context(playwright, li_at: str):
    browser = playwright.chromium.launch(
        headless=True,
        args=["--no-sandbox", "--disable-dev-shm-usage",
              "--disable-blink-features=AutomationControlled"],
    )
    ctx = browser.new_context(
        user_agent=(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36"
        ),
        viewport={"width": 1280, "height": 800},
        locale="en-US",
    )
    ctx.add_cookies(_li_cookies(li_at))
    try:
        from playwright_stealth import stealth
        stealth(ctx)
    except Exception:
        pass
    return browser, ctx


def validate_cookie(li_at: str) -> bool:
    """Return True if li_at cookie yields an authenticated LinkedIn session."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return False

    with sync_playwright() as p:
        browser, ctx = _make_context(p, li_at)
        try:
            page = ctx.new_page()
            page.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
            page.goto("https://www.linkedin.com/feed/", wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(2000)
            # If redirected to login page, cookie is invalid
            return "linkedin.com/feed" in page.url or "linkedin.com/in/" in page.url
        except Exception:
            return False
        finally:
            browser.close()


def search_people(li_at: str, company: str, keywords: str = "hr recruiter talent acquisition") -> list[dict]:
    """
    Search LinkedIn for people at `company` matching `keywords`.
    Returns list of {name, title, profile_url, company}.
    """
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return []

    results = []
    search_url = (
        f"https://www.linkedin.com/search/results/people/"
        f"?keywords={quote_plus(keywords)}"
        f"&company={quote_plus(company)}"
        f"&origin=FACETED_SEARCH"
    )

    with sync_playwright() as p:
        browser, ctx = _make_context(p, li_at)
        try:
            page = ctx.new_page()
            page.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
            page.goto(search_url, wait_until="domcontentloaded", timeout=25000)
            page.wait_for_timeout(3000)

            # Wait for result cards
            try:
                page.wait_for_selector(".reusable-search__result-container, .search-results__list", timeout=10000)
            except Exception:
                page.wait_for_timeout(3000)

            cards = page.query_selector_all(".reusable-search__result-container")
            if not cards:
                cards = page.query_selector_all("[data-chameleon-result-urn]")

            for card in cards[:10]:
                try:
                    name = _text(card, [
                        ".entity-result__title-text a span[aria-hidden='true']",
                        ".actor-name",
                        "span[aria-hidden='true']",
                    ])
                    title = _text(card, [
                        ".entity-result__primary-subtitle",
                        ".subline-level-1",
                    ])
                    subtitle = _text(card, [
                        ".entity-result__secondary-subtitle",
                        ".subline-level-2",
                    ])
                    link_el = card.query_selector("a.app-aware-link[href*='/in/']")
                    profile_url = link_el.get_attribute("href") if link_el else None
                    if profile_url and "?" in profile_url:
                        profile_url = profile_url.split("?")[0]

                    if name and profile_url:
                        results.append({
                            "name":        name.strip(),
                            "title":       title.strip() if title else "",
                            "company":     subtitle.strip() if subtitle else company,
                            "profile_url": profile_url,
                        })
                except Exception:
                    continue

            logger.info("LinkedIn people search '%s' @ '%s': %d results", keywords, company, len(results))
        finally:
            browser.close()

    return results


def send_connection_request(li_at: str, profile_url: str, message: str) -> dict:
    """
    Navigate to profile, click Connect, add note, send.
    Returns {success, error}.
    Note: LinkedIn connection note limit = 300 characters.
    """
    if len(message) > 300:
        message = message[:297] + "..."

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return {"success": False, "error": "Playwright not installed"}

    with sync_playwright() as p:
        browser, ctx = _make_context(p, li_at)
        try:
            page = ctx.new_page()
            page.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")

            clean_url = profile_url.split("?")[0].rstrip("/")
            page.goto(clean_url, wait_until="domcontentloaded", timeout=25000)
            page.wait_for_timeout(2500)

            # Try direct "Connect" button first
            connected = _try_connect(page, message)
            if not connected:
                # Some profiles hide Connect under "More" button
                connected = _try_more_connect(page, message)

            if connected:
                logger.info("Sent LinkedIn invite to %s", profile_url)
                return {"success": True, "error": None}
            else:
                return {"success": False, "error": "Could not find Connect button — may already be connected or profile restricted"}
        except Exception as e:
            logger.exception("LinkedIn invite failed for %s", profile_url)
            return {"success": False, "error": str(e)}
        finally:
            browser.close()


def _try_connect(page, message: str) -> bool:
    connect_btn = None
    for sel in [
        "button[aria-label^='Connect']",
        "button[aria-label^='Invite']",
        ".pvs-profile-actions button:has-text('Connect')",
        "button:has-text('Connect')",
    ]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                connect_btn = btn
                break
        except Exception:
            continue

    if not connect_btn:
        return False

    connect_btn.click()
    page.wait_for_timeout(1500)
    return _fill_and_send(page, message)


def _try_more_connect(page, message: str) -> bool:
    # Click "More" dropdown
    for sel in [
        "button[aria-label='More actions']",
        "button:has-text('More')",
        ".pvs-profile-actions__action:has-text('More')",
    ]:
        try:
            btn = page.query_selector(sel)
            if btn and btn.is_visible():
                btn.click()
                page.wait_for_timeout(1000)
                break
        except Exception:
            continue

    # Find "Connect" in dropdown
    for sel in [
        "div[aria-label^='Connect']",
        "span:has-text('Connect')",
        ".artdeco-dropdown__item:has-text('Connect')",
    ]:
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
    """Fill note textarea and click Send. Returns True on success."""
    # Click "Add a note"
    for sel in [
        "button[aria-label='Add a note']",
        "button:has-text('Add a note')",
        "#custom-message",
    ]:
        try:
            note_btn = page.query_selector(sel)
            if note_btn and note_btn.is_visible():
                note_btn.click()
                page.wait_for_timeout(800)
                break
        except Exception:
            continue

    # Fill message
    for sel in [
        "textarea[name='message']",
        "textarea#custom-message",
        ".connect-button-send-invite__custom-message",
        "textarea",
    ]:
        try:
            ta = page.query_selector(sel)
            if ta and ta.is_visible():
                ta.fill("")
                ta.type(message, delay=20)
                page.wait_for_timeout(500)
                break
        except Exception:
            continue

    # Send
    for sel in [
        "button[aria-label='Send invitation']",
        "button[aria-label='Send now']",
        "button:has-text('Send')",
        ".artdeco-modal__actionbar button.artdeco-button--primary",
    ]:
        try:
            send_btn = page.query_selector(sel)
            if send_btn and send_btn.is_visible():
                send_btn.click()
                page.wait_for_timeout(1500)
                return True
        except Exception:
            continue

    return False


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


# ── Message generator ─────────────────────────────────────────────────────────

def generate_message(
    recipient_first_name: str,
    company: str,
    role: str,
    sender_name: str,
    sender_headline: str,
) -> str:
    """
    Generate a <300 char LinkedIn connection note that asks for referral.
    Truncates headline if needed to stay under limit.
    """
    # Truncate headline to leave room for rest of message
    hl = sender_headline.strip()
    if len(hl) > 50:
        hl = hl[:47] + "..."

    msg = (
        f"Hi {recipient_first_name}! I'm {sender_name}, {hl}. "
        f"I'm exploring {role} opportunities at {company} and would love to connect. "
        f"Would you be open to referring me or sharing any openings? "
        f"Thanks!"
    )

    if len(msg) > 300:
        # Trim role mention to fit
        msg = (
            f"Hi {recipient_first_name}! I'm {sender_name}, {hl}. "
            f"Interested in opportunities at {company}. "
            f"Would you be open to referring me? Thanks!"
        )

    return msg[:300]
