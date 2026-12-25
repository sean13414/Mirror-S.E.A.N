"""Unit tests for the core S.E.A.N. orchestrator."""

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import pytest

from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.orchestrator import BASELINE_SYSTEM_PROMPT, SeanOrchestrator


class FakeLLMProvider(LLMProvider):
    """Deterministic in-memory provider for testing orchestrator logic."""

    def __init__(self, reply_text: str = "Independent answer") -> None:
        self.reply_text = reply_text
        self.last_messages: list[ChatMessage] = []
        self.last_system_prompt: str | None = None

    @property
    def provider_name(self) -> str:
        return "fake"

    @property
    def model_name(self) -> str:
        return "fake-1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        self.last_messages = messages
        self.last_system_prompt = system_prompt
        return LLMResponse(text=self.reply_text, model=self.model_name, provider=self.provider_name)

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        self.last_messages = messages
        self.last_system_prompt = system_prompt
        for word in self.reply_text.split(" "):
            yield word + " "


def test_orchestrator_reply_appends_user_message_and_system_prompt() -> None:
    fake = FakeLLMProvider("Verified output")
    orchestrator = SeanOrchestrator(fake)
    history = [ChatMessage(role="user", content="First question")]

    result = asyncio.run(orchestrator.reply("  Second question  ", history=history))

    assert result.text == "Verified output"
    assert fake.last_system_prompt == BASELINE_SYSTEM_PROMPT.strip()
    assert [m.content for m in fake.last_messages] == ["First question", "Second question"]


def test_orchestrator_rejects_blank_message() -> None:
    orchestrator = SeanOrchestrator(FakeLLMProvider())
    with pytest.raises(ValueError, match="empty"):
        asyncio.run(orchestrator.reply("   "))


def test_orchestrator_streams_chunks() -> None:
    orchestrator = SeanOrchestrator(FakeLLMProvider("Alpha Beta"))

    async def collect() -> str:
        return "".join([chunk async for chunk in orchestrator.stream_reply("Go")])

    assert asyncio.run(collect()).strip() == "Alpha Beta"


def test_orchestrator_persists_history_and_injects_memory_context(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "orch.db")
    retriever = MemoryRetriever(store)
    asyncio.run(retriever.save_memory("Laptop has 8 GB RAM and an i7-7820HQ CPU."))
    store.upsert_trait(
        "communication",
        "tone",
        "concise and direct",
        confidence="explicitly_confirmed",
        source="user_provided",
    )
    store.set_boundary("FamilyChannel", "Not the user's personal project.")

    fake = FakeLLMProvider("Got it.")
    orchestrator = SeanOrchestrator(fake, memory_store=store, retriever=retriever)

    first = asyncio.run(orchestrator.reply("How much RAM does my laptop have?"))
    assert first.conversation_id is not None
    assert fake.last_system_prompt is not None
    assert "concise and direct" in fake.last_system_prompt
    assert "FamilyChannel" in fake.last_system_prompt
    assert "8 GB RAM" in fake.last_system_prompt

    # Second turn in same conversation automatically receives prior turn history
    second = asyncio.run(
        orchestrator.reply("Can it run a 70B local model?", conversation_id=first.conversation_id)
    )
    assert second.conversation_id == first.conversation_id
    assert [m.content for m in fake.last_messages] == [
        "How much RAM does my laptop have?",
        "Got it.",
        "Can it run a 70B local model?",
    ]

