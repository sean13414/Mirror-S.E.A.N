"""Abstract LLM gateway interfaces and shared data models.

Every model backend (Gemini, Ollama, Groq, or test fakes) implements
`LLMProvider` so the rest of `sean_core` stays completely vendor-agnostic.
"""

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Any, Literal

from pydantic import BaseModel, Field


class AttachmentPayload(BaseModel):
    """Inline multimodal file attachment (image, PDF, audio) sent alongside a turn."""

    name: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=3, max_length=120)
    data_base64: str = Field(min_length=1, max_length=12_000_000)


class ChatMessage(BaseModel):
    """A single turn in a conversation."""

    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1)
    attachments: list[AttachmentPayload] = Field(default_factory=list)


class LLMResponse(BaseModel):
    """Normalized response returned by any LLM provider."""

    text: str
    model: str
    provider: str
    usage: dict[str, int] | None = None
    conversation_id: str | None = None
    support_mode: str = "standard"
    emotional_intent: str = "none"
    critique_used: bool = False
    tools_used: list[str] = Field(default_factory=list)
    plan_used: bool = False
    avatar_actions: list[dict[str, Any]] = Field(default_factory=list)
    learned_items: list[str] = Field(default_factory=list)


class LLMProviderError(RuntimeError):
    """Raised when an LLM backend is misconfigured, unreachable, or fails."""


class LLMProvider(ABC):
    """Contract that every LLM adapter must satisfy."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Short identifier for this provider (e.g., ``gemini`` or ``ollama``)."""

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Active model name used by this provider."""

    @abstractmethod
    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        """Generate a complete response for the given conversation messages."""

    @abstractmethod
    def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        """Yield incremental text chunks as the model generates them."""
