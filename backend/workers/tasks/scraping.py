import asyncio
import uuid
from typing import Optional

from backend.workers.celery_app import celery_app
from backend.core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(
    name="backend.workers.tasks.scraping.scrape_jobs",
    bind=True,
    max_retries=3,
    default_retry_delay=60,
)
def scrape_jobs(
    self,
    source: str,
    query: str,
    location: Optional[str] = None,
    max_pages: int = 5,
) -> dict:
    """Scrape jobs from a provider and upsert into the database."""
    logger.info("Starting scrape job", source=source, query=query, location=location)
    try:
        result = asyncio.run(_scrape_and_save(source, query, location, max_pages))
        logger.info("Scrape job complete", **result)
        return result
    except Exception as exc:
        logger.error("Scrape job failed", error=str(exc), source=source)
        raise self.retry(exc=exc)


async def _scrape_and_save(
    source: str, query: str, location: Optional[str], max_pages: int
) -> dict:
    from backend.models.job import JobSource
    from backend.scraper.registry import get_provider
    from backend.scraper.base import ScrapeConfig
    from backend.db.session import AsyncSessionFactory
    from backend.repositories.job import JobRepository
    from backend.services.job import JobService

    provider = get_provider(JobSource(source))
    config = ScrapeConfig(max_pages=max_pages)
    scrape_result = await provider.scrape(query, location, config)

    created = 0
    updated = 0
    async with AsyncSessionFactory() as session:
        async with session.begin():
            job_service = JobService(JobRepository(session))
            for job_in in scrape_result.jobs:
                _, is_new = await job_service.upsert_from_scrape(job_in)
                if is_new:
                    created += 1
                else:
                    updated += 1

    return {
        "source": source,
        "pages_scraped": scrape_result.pages_scraped,
        "created": created,
        "updated": updated,
        "errors": scrape_result.errors,
    }
