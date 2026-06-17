from typing import Dict, Type

from backend.models.job import JobSource
from backend.scraper.base import BaseProvider


_registry: Dict[JobSource, Type[BaseProvider]] = {}


def register(provider_cls: Type[BaseProvider]) -> Type[BaseProvider]:
    """Decorator: register a provider class by its source."""
    _registry[provider_cls.source] = provider_cls
    return provider_cls


def get_provider(source: JobSource) -> BaseProvider:
    cls = _registry.get(source)
    if not cls:
        raise KeyError(f"No provider registered for source: {source}")
    return cls()


def list_providers() -> list[JobSource]:
    return list(_registry.keys())
