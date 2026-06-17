from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, AsyncGenerator, Dict, List, Optional

from backend.models.job import JobSource
from backend.schemas.job import JobCreate


@dataclass
class ScrapeConfig:
    """Per-run config passed to providers."""
    max_pages: int = 5
    delay_seconds: float = 2.0
    proxy_url: Optional[str] = None
    headless: bool = True
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ScrapeResult:
    jobs: List[JobCreate]
    source: JobSource
    pages_scraped: int
    errors: List[str] = field(default_factory=list)


class BaseProvider(ABC):
    """All job-board providers implement this interface."""

    source: JobSource

    @abstractmethod
    async def scrape(
        self,
        query: str,
        location: Optional[str] = None,
        config: Optional[ScrapeConfig] = None,
    ) -> ScrapeResult:
        """Scrape jobs matching query+location. Yield a ScrapeResult."""
        ...

    @abstractmethod
    async def scrape_job_detail(self, source_url: str) -> Optional[JobCreate]:
        """Fetch full details for a single job URL."""
        ...

    async def health_check(self) -> bool:
        """Return True if provider is reachable."""
        return True

    def _make_job(self, **kwargs) -> JobCreate:
        return JobCreate(source=self.source, **kwargs)
