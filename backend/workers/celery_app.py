from celery import Celery

from backend.core.config import settings

celery_app = Celery(
    "jobpilot",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=[
        "backend.workers.tasks.scraping",
        "backend.workers.tasks.ai_parsing",
        "backend.workers.tasks.auto_apply",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "backend.workers.tasks.scraping.*": {"queue": "scraping"},
        "backend.workers.tasks.ai_parsing.*": {"queue": "ai"},
    },
)
