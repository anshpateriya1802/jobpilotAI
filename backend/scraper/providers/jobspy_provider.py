import re
from typing import Optional
from urllib.parse import urlparse

import jobspy

from backend.models.job import JobSource
from backend.schemas.job import JobCreate
from backend.scraper.base import BaseProvider, ScrapeConfig, ScrapeResult
from backend.scraper.registry import register

# Map domain keywords → jobspy site_name values (jobspy handles these natively)
_DOMAIN_TO_JOBSPY: dict[str, str] = {
    "linkedin": "linkedin",
    "indeed": "indeed",
    "glassdoor": "glassdoor",
    "ziprecruiter": "zip_recruiter",
    "zip_recruiter": "zip_recruiter",
    "google": "google",
    "bayt": "bayt",
    "bdjobs": "bdjobs",
}

# Sites jobspy can handle (excluding naukri — their API requires reCAPTCHA, use Playwright instead)
_JOBSPY_SUPPORTED = {"linkedin", "indeed", "glassdoor", "zip_recruiter", "google", "bayt", "bdjobs"}

# Domains handled by dedicated Playwright scrapers
_DEDICATED_SCRAPERS: dict[str, str] = {
    "naukri": "naukri",
    "internshala": "internshala",
    "shine": "shine",
    "monster": "monster",
    "foundit": "foundit",
}

# Default platforms when user makes no selection (fast, global)
DEFAULT_SITES = ["indeed", "linkedin", "glassdoor", "zip_recruiter"]


def _resolve_custom_sites(custom_urls: list[str]) -> tuple[list[str], list[str], list[tuple[str, str]]]:
    """Return (jobspy_site_names, generic_urls, [(dedicated_scraper_name, url)])."""
    jobspy_sites: list[str] = []
    generic_urls: list[str] = []
    dedicated: list[tuple[str, str]] = []

    for url in custom_urls:
        domain = urlparse(url).netloc.lower().lstrip("www.")
        # Check jobspy-supported
        jobspy_match = None
        for key, name in _DOMAIN_TO_JOBSPY.items():
            if key in domain:
                jobspy_match = name
                break
        if jobspy_match:
            if jobspy_match not in jobspy_sites:
                jobspy_sites.append(jobspy_match)
            continue
        # Check dedicated scrapers
        dedicated_match = None
        for key, scraper in _DEDICATED_SCRAPERS.items():
            if key in domain:
                dedicated_match = scraper
                break
        if dedicated_match:
            dedicated.append((dedicated_match, url))
        else:
            generic_urls.append(url)

    return jobspy_sites, generic_urls, dedicated

_SOURCE_MAP = {
    "linkedin": JobSource.LINKEDIN,
    "indeed": JobSource.INDEED,
    "glassdoor": JobSource.OTHER,
    "zip_recruiter": JobSource.OTHER,
    "google": JobSource.OTHER,
}


def _clean(val) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    return s if s and s.lower() not in ("nan", "none", "") else None


def _to_int(val) -> Optional[int]:
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


def _row_to_job(row) -> Optional[JobCreate]:
    title = _clean(row.get("title"))
    company = _clean(row.get("company"))
    if not title or not company:
        return None

    site = str(row.get("site", "")).lower()
    source = _SOURCE_MAP.get(site, JobSource.OTHER)

    skills_raw = row.get("job_function", "") or ""
    skills = [s.strip() for s in re.split(r"[,;]", str(skills_raw)) if s.strip()] or None

    desc = _clean(row.get("description")) or ""
    # Extract contact info from description
    emails = list(set(re.findall(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", desc)))
    phones = list(set(re.findall(r"(?:\+?1[\s\-.]?)?\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]?\d{4}", desc)))

    raw = {}
    if emails:
        raw["contact_emails"] = emails
    if phones:
        raw["contact_phones"] = phones
    # Always store origin so frontend can display it when source == OTHER
    if site:
        raw["scraped_from"] = site

    return JobCreate(
        title=title,
        company=company,
        location=_clean(row.get("location")),
        description=desc or None,
        source=source,
        source_url=_clean(row.get("job_url")),
        source_id=_clean(row.get("id")),
        is_remote=bool(row.get("is_remote", False)),
        salary_min=_to_int(row.get("min_amount")),
        salary_max=_to_int(row.get("max_amount")),
        salary_currency=_clean(row.get("currency")) or "USD",
        skills_required=skills,
        raw_data=raw,
    )


_NAUKRI_KEY = "naukri"


def scrape_sync(
    query: str,
    location: Optional[str] = None,
    results_wanted: int = 20,
    is_remote: Optional[bool] = None,
    job_type: Optional[str] = None,
    experience_level: Optional[str] = None,
    hours_old: Optional[int] = None,
    custom_site_urls: Optional[list[str]] = None,
    selected_sites: Optional[list[str]] = None,
    company_name: Optional[str] = None,
) -> list[JobCreate]:
    """Blocking call — run in a thread executor from async context.

    selected_sites: explicit list of platform keys to scrape.
                    Empty/None → scrape all defaults.
    company_name: when set, restricts results to this company across all platforms.
    """
    # When role+company: search by role only, company is post-filter.
    # When company only: search by company name.
    base = query.strip() if query else ""
    search_term = base if base else (company_name.strip() if company_name else "")
    if experience_level and search_term:
        search_term = f"{experience_level} {search_term}"

    extra_jobspy, generic_urls, dedicated_scrapers = _resolve_custom_sites(custom_site_urls or [])

    # Filter jobspy sites based on user selection
    if selected_sites:
        # Include any selected site that jobspy supports (not limited to DEFAULT_SITES)
        requested_jobspy = [s for s in selected_sites if s in _JOBSPY_SUPPORTED]
        site_names = list(dict.fromkeys(requested_jobspy + [s for s in extra_jobspy if s not in requested_jobspy]))
    else:
        site_names = list(dict.fromkeys(DEFAULT_SITES + extra_jobspy))

    jobs: list[JobCreate] = []

    # When filtering by company, fetch more raw results since post-filter will trim
    effective_results = min(results_wanted * 3, 60) if company_name else results_wanted

    # Run jobspy only if there are jobspy-supported sites selected
    if site_names:
        kwargs: dict = dict(
            site_name=site_names,
            search_term=search_term,
            location=location or "",
            results_wanted=effective_results,
            hours_old=hours_old if hours_old else 720,
            country_indeed="USA",
        )
        if is_remote is True:
            kwargs["is_remote"] = True
        if job_type:
            kwargs["job_type"] = job_type

        try:
            df = jobspy.scrape_jobs(**kwargs)
            for _, row in df.iterrows():
                job = _row_to_job(row.to_dict())
                if job:
                    jobs.append(job)
        except Exception:
            pass

    # Dispatch dedicated Playwright scrapers — respect selected_sites filter
    # naukri + internshala both use Playwright (naukri API requires reCAPTCHA)
    _EXPLICIT_DEDICATED = {"naukri", "internshala"}
    ran_dedicated: set[str] = set()

    # From custom URLs added by user
    for scraper_name, url in dedicated_scrapers:
        if scraper_name in ran_dedicated:
            continue
        if selected_sites and scraper_name not in selected_sites:
            continue
        ran_dedicated.add(scraper_name)
        try:
            jobs.extend(_run_dedicated(scraper_name, query, location, results_wanted))
        except Exception:
            pass

    # From platform chips (no custom URL needed)
    if selected_sites:
        for key in selected_sites:
            if key in _EXPLICIT_DEDICATED and key not in ran_dedicated:
                try:
                    jobs.extend(_run_dedicated(key, query, location, results_wanted))
                    ran_dedicated.add(key)
                except Exception:
                    pass

    # Adaptive scrape for unsupported custom sites
    if generic_urls:
        from backend.scraper.adaptive import adaptive_scrape
        for gurl in generic_urls:
            try:
                jobs.extend(adaptive_scrape(gurl, query, results_wanted))
            except Exception:
                pass

    # Company filter: keep jobs where company name matches (substring after normalization)
    if company_name:
        needle = _normalize_company(company_name)
        jobs = [j for j in jobs if _company_matches(needle, _normalize_company(j.company or ""))]

    return jobs


_COMPANY_STRIP = re.compile(
    r"\b(inc|incorporated|ltd|llc|corp|corporation|limited|pvt|private|group|holdings|co|technologies|technology|solutions|services|systems|platforms|global)\b\.?$",
    re.IGNORECASE,
)

_WHITESPACE = re.compile(r"\s+")


def _normalize_company(name: str) -> str:
    name = _COMPANY_STRIP.sub("", name)
    name = _COMPANY_STRIP.sub("", name)  # second pass for chained suffixes
    name = _WHITESPACE.sub(" ", name).strip(" ,.")
    return name.lower()


def _company_matches(needle: str, haystack: str) -> bool:
    if needle in haystack:
        return True
    # Also check if haystack starts with needle (common: "Google" matches "google careers")
    if haystack.startswith(needle):
        return True
    # Tokenized: all needle tokens appear in haystack tokens
    needle_tokens = set(needle.split())
    haystack_tokens = set(haystack.split())
    return needle_tokens.issubset(haystack_tokens)


def _run_dedicated(name: str, query: str, location: Optional[str], results_wanted: int) -> list[JobCreate]:
    if name == "naukri":
        from backend.scraper.providers.naukri_provider import scrape_naukri
        return scrape_naukri(query, location, results_wanted=min(results_wanted, 20))
    if name == "internshala":
        from backend.scraper.providers.internshala_provider import scrape_internshala
        return scrape_internshala(query, location, results_wanted=min(results_wanted, 20))
    return []


def _generic_scrape(query: str, urls: list[str]) -> list[JobCreate]:
    """Best-effort scrape of arbitrary job site URLs — extracts any job-like cards found."""
    try:
        import requests
        from bs4 import BeautifulSoup
    except ImportError:
        return []

    jobs: list[JobCreate] = []
    headers = {"User-Agent": "Mozilla/5.0 (compatible; JobPilotBot/1.0)"}

    for base_url in urls:
        try:
            domain = urlparse(base_url).netloc
            # Try appending query as search param
            search_url = f"{base_url.rstrip('/')}/jobs?q={query.replace(' ', '+')}"
            resp = requests.get(search_url, headers=headers, timeout=10)
            if resp.status_code != 200:
                resp = requests.get(base_url, headers=headers, timeout=10)
            soup = BeautifulSoup(resp.text, "html.parser")

            # Heuristic: find elements that look like job listings
            for el in soup.find_all(["article", "li", "div"], limit=50):
                text = el.get_text(separator=" ", strip=True)
                # Skip tiny or huge blocks
                if len(text) < 40 or len(text) > 2000:
                    continue
                # Must contain job-like words
                if not re.search(r"\b(?:engineer|developer|designer|manager|analyst|intern|position|role|job)\b", text, re.I):
                    continue
                # Try to find a link
                link = el.find("a", href=True)
                href = link["href"] if link else None
                if href and not href.startswith("http"):
                    href = base_url.rstrip("/") + "/" + href.lstrip("/")

                # First line as title
                lines = [l.strip() for l in text.split("\n") if l.strip()]
                title = lines[0][:120] if lines else "Job Listing"

                jobs.append(JobCreate(
                    title=title,
                    company=domain,
                    location=None,
                    description=text[:500],
                    source=JobSource.OTHER,
                    source_url=href,
                    source_id=None,
                    is_remote=False,
                    raw_data={"scraped_from": base_url},
                ))
                if len(jobs) >= 10:
                    break
        except Exception:
            continue

    return jobs


@register
class JobSpyProvider(BaseProvider):
    """Scrapes LinkedIn, Indeed, Glassdoor, ZipRecruiter via python-jobspy."""

    source = JobSource.OTHER  # multi-source; per-row source is set in _row_to_job

    async def scrape(
        self,
        query: str,
        location: Optional[str] = None,
        config: Optional[ScrapeConfig] = None,
    ) -> ScrapeResult:
        cfg = config or ScrapeConfig()
        results_wanted = min(cfg.max_pages * 10, 50)

        errors: list[str] = []
        jobs: list[JobCreate] = []

        try:
            df = jobspy.scrape_jobs(
                site_name=["indeed", "linkedin", "glassdoor", "zip_recruiter"],
                search_term=query,
                location=location or "",
                results_wanted=results_wanted,
                hours_old=72,
                country_indeed="USA",
            )
        except Exception as e:
            errors.append(str(e))
            return ScrapeResult(jobs=[], source=self.source, pages_scraped=0, errors=errors)

        for _, row in df.iterrows():
            job = _row_to_job(row.to_dict())
            if job:
                jobs.append(job)

        return ScrapeResult(
            jobs=jobs,
            source=self.source,
            pages_scraped=1,
            errors=errors,
        )

    async def scrape_job_detail(self, source_url: str) -> Optional[JobCreate]:
        return None
