import re
from typing import Optional

import jobspy

from backend.models.job import JobSource
from backend.schemas.job import JobCreate
from backend.scraper.base import BaseProvider, ScrapeConfig, ScrapeResult
from backend.scraper.registry import register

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
        raw_data=raw if raw else None,
    )


def scrape_sync(
    query: str,
    location: Optional[str] = None,
    results_wanted: int = 20,
    is_remote: Optional[bool] = None,
    job_type: Optional[str] = None,
    experience_level: Optional[str] = None,
    hours_old: Optional[int] = None,
) -> list[JobCreate]:
    """Blocking call — run in a thread executor from async context."""
    search_term = query
    if experience_level:
        search_term = f"{experience_level} {query}"

    kwargs: dict = dict(
        site_name=["indeed", "linkedin", "glassdoor", "zip_recruiter"],
        search_term=search_term,
        location=location or "",
        results_wanted=results_wanted,
        hours_old=hours_old if hours_old else 720,
        country_indeed="USA",
    )
    if is_remote is True:
        kwargs["is_remote"] = True
    if job_type:
        kwargs["job_type"] = job_type

    try:
        df = jobspy.scrape_jobs(**kwargs)
    except Exception:
        return []

    jobs: list[JobCreate] = []
    for _, row in df.iterrows():
        job = _row_to_job(row.to_dict())
        if job:
            jobs.append(job)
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
