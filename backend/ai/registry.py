from typing import Optional

from backend.ai.base import AIProvider, BaseAIProvider
from backend.core.config import settings


def get_ai_provider(provider: Optional[AIProvider] = None) -> BaseAIProvider:
    """Return the best available AI provider. Falls back down the chain."""
    target = provider or _detect_default()

    if target == AIProvider.ANTHROPIC:
        from backend.ai.providers.anthropic_provider import AnthropicProvider
        return AnthropicProvider()

    if target == AIProvider.OPENAI:
        from backend.ai.providers.openai_provider import OpenAIProvider
        return OpenAIProvider()

    raise ValueError(f"No AI provider configured for: {target}")


def _detect_default() -> AIProvider:
    if settings.ANTHROPIC_API_KEY:
        return AIProvider.ANTHROPIC
    if settings.OPENAI_API_KEY:
        return AIProvider.OPENAI
    raise ValueError(
        "No AI API key configured. Set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env"
    )
