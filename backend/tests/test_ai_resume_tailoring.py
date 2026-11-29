"""Tests for the AI Resume Editor (tailor-resume) token handling.

Regression coverage for issue #1: the AI resume feature "always runs out of
tokens". The endpoint must request a large enough output budget and must parse
model output robustly (markdown fences / surrounding prose / truncation-safe
extraction) instead of a raw json.loads on the full response.
"""
import uuid
from types import SimpleNamespace

import pytest

from backend.ai.base import CompletionRequest, Message
from backend.api.v1.routes.applications import _extract_json_object, tailor_resume


# ── CompletionRequest output budget ──────────────────────────────────────────

def test_completion_request_default_max_tokens_not_tiny():
    """Output token budget must not silently truncate large AI responses."""
    req = CompletionRequest(messages=[Message(role="user", content="hi")])
    assert req.max_tokens >= 8192


# ── _extract_json_object robustness ──────────────────────────────────────────

def test_extract_json_plain():
    assert _extract_json_object('{"a": 1}') == {"a": 1}


def test_extract_json_fenced():
    text = '```json\n{"suggestions": [], "overall_fit": "ok"}\n```'
    assert _extract_json_object(text) == {"suggestions": [], "overall_fit": "ok"}


def test_extract_json_fenced_no_lang():
    text = '```\n{"a": 2}\n```'
    assert _extract_json_object(text) == {"a": 2}


def test_extract_json_with_surrounding_prose():
    text = 'Sure! Here is the JSON:\n{"a": 3}\nHope this helps.'
    assert _extract_json_object(text) == {"a": 3}


def test_extract_json_empty_raises():
    with pytest.raises(ValueError):
        _extract_json_object("   ")


def test_extract_json_no_object_raises():
    with pytest.raises(ValueError):
        _extract_json_object("no json here at all")


# ── tailor_resume endpoint ───────────────────────────────────────────────────

class _FakeProvider:
    def __init__(self, content: str):
        self._content = content
        self.captured: dict = {}

    def user_message(self, content: str) -> Message:
        return Message(role="user", content=content)

    async def complete(self, req: CompletionRequest):
        self.captured["max_tokens"] = req.max_tokens
        self.captured["messages"] = req.messages
        return SimpleNamespace(content=self._content)


class _FakeService:
    async def get(self, application_id, user_id):
        return SimpleNamespace(
            job=SimpleNamespace(
                title="Software Engineer",
                company="Acme",
                description="Build APIs with Python and FastAPI.",
            )
        )


@pytest.mark.asyncio
async def test_tailor_resume_requests_large_budget_and_parses_fenced_output(monkeypatch):
    fenced = (
        '```json\n'
        '{"suggestions": [{"section": "Summary", "issue": "x", "action": "y", "example": "z"}], '
        '"keywords_missing": ["FastAPI"], "keywords_present": ["Python"], "overall_fit": "good"}\n'
        '```'
    )
    provider = _FakeProvider(fenced)
    monkeypatch.setattr("backend.ai.registry.get_ai_provider", lambda *a, **k: provider)

    current_user = SimpleNamespace(id=uuid.uuid4(), resume_text="Python developer. " * 500)

    result = await tailor_resume(
        application_id=uuid.uuid4(),
        current_user=current_user,
        app_service=_FakeService(),
    )

    # Asked the provider for a large output budget so output is not truncated.
    assert provider.captured["max_tokens"] >= 8192
    # Concise, bounded-output instruction present in the prompt.
    prompt = provider.captured["messages"][-1].content
    assert "no markdown code fences" in prompt
    # Resume input is truncated to keep the prompt within context limits.
    assert len(prompt) < 12_000
    # Fenced JSON from the model is parsed correctly.
    assert result["tailoring"]["keywords_missing"] == ["FastAPI"]
    assert result["tailoring"]["overall_fit"] == "good"
