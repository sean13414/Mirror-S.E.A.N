"""Integration tests for Phase 3 Step 3.3 Tri-Perspective Orchestration & Seeder."""

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path

from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore, import_profile_json
from sean_core.orchestrator import SeanOrchestrator


class RecordingLLM(LLMProvider):
    """Records every prompt and call count to verify routing and safety bypass."""

    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    @property
    def provider_name(self) -> str:
        return "recording"

    @property
    def model_name(self) -> str:
        return "rec-1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        self.calls.append(
            {
                "messages": messages,
                "system_prompt": system_prompt,
                "temperature": temperature,
            }
        )
        if system_prompt and "Independent Reasoning Critic" in system_prompt:
            critique = {
                "assumptions_spotted": ["Pooling RAM over Wi-Fi works like local RAM"],
                "potential_flaws": ["Network latency makes RAM pooling impractical"],
                "uncertainty_points": ["Unused desktop GPU specs are unknown"],
                "disagreement_needed": True,
                "guidance_summary": "Challenge the RAM-pooling premise clearly.",
            }
            return LLMResponse(
                text=json.dumps(critique),
                model=self.model_name,
                provider=self.provider_name,
            )
        return LLMResponse(
            text="Final grounded response.",
            model=self.model_name,
            provider=self.provider_name,
        )

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        self.calls.append(
            {
                "messages": messages,
                "system_prompt": system_prompt,
                "temperature": temperature,
            }
        )
        yield "Streamed grounded response."


def test_false_premise_triggers_independent_critique_and_adaptive_profile(
    tmp_path: Path,
) -> None:
    store = MemoryStore(tmp_path / "tri.db")
    store.upsert_trait(
        "communication",
        "tone",
        "conversational and direct",
        confidence="explicitly_confirmed",
        source="user_provided",
    )
    store.set_boundary("FamilyChannel", "Parents' project, not user's own project.")
    llm = RecordingLLM()
    orchestrator = SeanOrchestrator(llm, memory_store=store, retriever=MemoryRetriever(store))

    res = asyncio.run(
        orchestrator.reply("I heard pooling RAM over Wi-Fi gives 16 GB RAM, help me set it up.")
    )

    assert res.critique_used is True
    assert res.support_mode == "standard"
    # Two LLM calls: 1) Critic pre-check, 2) Final adaptive response
    assert len(llm.calls) == 2
    final_prompt = str(llm.calls[1]["system_prompt"])
    assert "conversational and direct" in final_prompt
    assert "FamilyChannel" in final_prompt
    assert "Pooling RAM over Wi-Fi works like local RAM" in final_prompt


def test_safety_escalation_bypasses_llm_and_persists_safely(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "safety.db")
    llm = RecordingLLM()
    orchestrator = SeanOrchestrator(llm, memory_store=store)

    res = asyncio.run(orchestrator.reply("I feel hopeless and want to hurt myself."))

    assert res.support_mode == "safety_escalation"
    assert res.critique_used is False
    assert res.provider == "deterministic"
    assert "trusted" in res.text.lower()
    # Zero LLM calls made during safety escalation
    assert len(llm.calls) == 0
    assert res.conversation_id is not None
    assert len(store.get_messages(res.conversation_id)) == 2


def test_listen_only_skips_critique_and_does_not_overwrite_profile(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "listen.db")
    llm = RecordingLLM()
    orchestrator = SeanOrchestrator(llm, memory_store=store)

    res = asyncio.run(
        orchestrator.reply("I'm upset about today, please just listen, I don't want advice.")
    )

    assert res.support_mode == "listen_only"
    assert res.critique_used is False
    assert len(llm.calls) == 1
    assert "Active listening mode" in str(llm.calls[0]["system_prompt"])
    # Temporary mood must never be written into permanent profile_traits
    assert store.get_profile() == []


def test_profile_seeder_imports_once_and_respects_manual_edits(tmp_path: Path) -> None:
    seed_file = tmp_path / "seed.json"
    seed_file.write_text(
        json.dumps(
            {
                "traits": [
                    {
                        "domain": "communication",
                        "key": "tone",
                        "value": "seed tone",
                        "confidence": "explicitly_confirmed",
                        "source": "user_provided",
                    }
                ],
                "boundaries": [
                    {
                        "name": "ExternalProj",
                        "reason": "Belongs to family.",
                        "active": True,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    store = MemoryStore(tmp_path / "seed.db")
    first = import_profile_json(store, seed_file)
    assert first == {"traits_added": 1, "boundaries_added": 1}

    # Simulate user editing the trait manually, then re-running seeder
    store.upsert_trait(
        "communication",
        "tone",
        "user edited tone",
        confidence="explicitly_confirmed",
        source="user_provided",
    )
    second = import_profile_json(store, seed_file, overwrite=False)
    assert second == {"traits_added": 0, "boundaries_added": 0}
    assert store.get_profile(domain="communication")[0].value == "user edited tone"
