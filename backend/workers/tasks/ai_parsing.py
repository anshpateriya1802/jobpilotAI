import asyncio
import json
import uuid

from backend.workers.celery_app import celery_app
from backend.core.logging import get_logger

logger = get_logger(__name__)

_PARSE_JOB_PROMPT = """\
Extract structured information from this job posting. Return valid JSON with keys:
title, company, location, skills_required (list), salary_min (int|null), salary_max (int|null), is_remote (bool).

Job posting:
{raw_text}
"""

_MATCH_SCORE_PROMPT = """\
Score how well this resume matches this job description on a scale 0.0–1.0.
Return JSON: {{"score": float, "reasons": [str]}}

Job:
{job_description}

Resume:
{resume_text}
"""


@celery_app.task(
    name="backend.workers.tasks.ai_parsing.parse_job",
    bind=True,
    max_retries=2,
    default_retry_delay=30,
)
def parse_job(self, job_id: str, raw_text: str) -> dict:
    """Use AI to extract structured fields from raw job text and update the job."""
    logger.info("Parsing job with AI", job_id=job_id)
    try:
        result = asyncio.run(_parse_and_update(job_id, raw_text))
        return result
    except Exception as exc:
        logger.error("AI parse job failed", error=str(exc), job_id=job_id)
        raise self.retry(exc=exc)


@celery_app.task(
    name="backend.workers.tasks.ai_parsing.compute_match_score",
    bind=True,
    max_retries=2,
    default_retry_delay=30,
)
def compute_match_score(self, application_id: str, resume_text: str) -> dict:
    """Compute AI match score between resume and job, save to application."""
    logger.info("Computing match score", application_id=application_id)
    try:
        result = asyncio.run(_score_and_update(application_id, resume_text))
        return result
    except Exception as exc:
        logger.error("Match score failed", error=str(exc), application_id=application_id)
        raise self.retry(exc=exc)


async def _parse_and_update(job_id: str, raw_text: str) -> dict:
    from backend.ai.registry import get_ai_provider
    from backend.ai.base import CompletionRequest
    from backend.db.session import AsyncSessionFactory
    from backend.repositories.job import JobRepository

    provider = get_ai_provider()
    request = CompletionRequest(
        messages=[provider.user_message(_PARSE_JOB_PROMPT.format(raw_text=raw_text))]
    )
    response = await provider.complete(request)
    parsed = json.loads(response.content)

    async with AsyncSessionFactory() as session:
        async with session.begin():
            repo = JobRepository(session)
            job = await repo.get(uuid.UUID(job_id))
            if job:
                await repo.update(job, {k: v for k, v in parsed.items() if v is not None})

    return {"job_id": job_id, "parsed": parsed}


async def _score_and_update(application_id: str, resume_text: str) -> dict:
    from backend.ai.registry import get_ai_provider
    from backend.ai.base import CompletionRequest
    from backend.db.session import AsyncSessionFactory
    from backend.repositories.application import ApplicationRepository

    async with AsyncSessionFactory() as session:
        async with session.begin():
            repo = ApplicationRepository(session)
            app = await repo.get_with_job(uuid.UUID(application_id))
            if not app or not app.job:
                return {"error": "application or job not found"}

            job_desc = f"{app.job.title}\n{app.job.description or ''}"
            provider = get_ai_provider()
            request = CompletionRequest(
                messages=[
                    provider.user_message(
                        _MATCH_SCORE_PROMPT.format(
                            job_description=job_desc, resume_text=resume_text
                        )
                    )
                ]
            )
            response = await provider.complete(request)
            result = json.loads(response.content)
            await repo.update(app, {"match_score": result["score"]})

    return {"application_id": application_id, "score": result["score"]}
