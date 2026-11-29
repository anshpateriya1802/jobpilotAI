from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class AIProvider(str, Enum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    OLLAMA = "ollama"


@dataclass
class Message:
    role: str  # "system" | "user" | "assistant"
    content: str


@dataclass
class CompletionRequest:
    messages: List[Message]
    model: Optional[str] = None
    temperature: float = 0.3
    max_tokens: int = 8192
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class CompletionResponse:
    content: str
    provider: AIProvider
    model: str
    input_tokens: int
    output_tokens: int
    raw: Optional[Any] = None


class BaseAIProvider(ABC):
    provider: AIProvider

    @abstractmethod
    async def complete(self, request: CompletionRequest) -> CompletionResponse:
        ...

    @abstractmethod
    async def health_check(self) -> bool:
        ...

    def system_message(self, content: str) -> Message:
        return Message(role="system", content=content)

    def user_message(self, content: str) -> Message:
        return Message(role="user", content=content)
