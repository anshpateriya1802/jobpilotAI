from typing import Optional

from backend.ai.base import (
    AIProvider,
    BaseAIProvider,
    CompletionRequest,
    CompletionResponse,
    Message,
)
from backend.core.config import settings


class AnthropicProvider(BaseAIProvider):
    provider = AIProvider.ANTHROPIC
    DEFAULT_MODEL = "claude-haiku-4-5-20251001"

    def __init__(self, model: Optional[str] = None):
        self.model = model or self.DEFAULT_MODEL
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                import anthropic
            except ImportError:
                raise ImportError("anthropic package required: pip install anthropic")
            self._client = anthropic.AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)
        return self._client

    def _split_system(self, messages: list[Message]) -> tuple[Optional[str], list[dict]]:
        system = None
        rest = []
        for m in messages:
            if m.role == "system":
                system = m.content
            else:
                rest.append({"role": m.role, "content": m.content})
        return system, rest

    async def complete(self, request: CompletionRequest) -> CompletionResponse:
        client = self._get_client()
        model = request.model or self.model
        system, messages = self._split_system(request.messages)

        kwargs = dict(
            model=model,
            messages=messages,
            max_tokens=request.max_tokens,
            **request.extra,
        )
        if system:
            kwargs["system"] = system

        response = await client.messages.create(**kwargs)

        return CompletionResponse(
            content=response.content[0].text,
            provider=self.provider,
            model=model,
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens,
            raw=response,
        )

    async def health_check(self) -> bool:
        try:
            client = self._get_client()
            await client.messages.create(
                model=self.DEFAULT_MODEL,
                max_tokens=1,
                messages=[{"role": "user", "content": "ping"}],
            )
            return True
        except Exception:
            return False
