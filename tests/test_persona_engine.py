"""Unit tests for Phase 3 Step 3.2 Adaptive Profile and Independent Critic."""

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

from sean_core.llm import ChatMessage, LLMProvider, LLMProviderError, LLMResponse
from sean_core.memory.models import ContextBoundary, ProfileTrait
from sean_core.persona import (
    IndependentCritic,
    compose_adaptive_guidance,
    format_critique_guidance,
    needs_deep_critique,
    select_relevant_domains,
)


class CritiqueStubLLM(LLMProvider):
    def __init__(self, text: str, *, should_fail: bool = False) -> None:
        self._text = text
        self._should_fail = should_fail

    @property
    def provider_name(self) -> str:
        return "stub"

    @property
    def model_name(self) -> str:
        return "stub-critic"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        if self._should_fail:
            raise LLMProviderError("API offline")
        return LLMResponse(text=self._text, model=self.model_name, provider=self.provider_name)

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        yield self._text


def test_adaptive_guidance_filters_domains_confidence_and_boundaries() -> None:
    now = "2026-12-11T00:00:00+00:00"
    traits = [
        ProfileTrait(
            domain="communication",
            key="tone",
            value="concise and conversational",
            confidence="explicitly_confirmed",
            source="user_provided",
            updated_at=now,
        ),
        ProfileTrait(
            domain="learning",
            key="python_style",
            value="learn by building small experiments",
            confidence="strongly_observed",
            source="user_provided",
            updated_at=now,
        ),
        ProfileTrait(
            domain="humour",
            key="style",
            value="light playful remarks",
            confidence="tentatively_inferred",
            source="inferred",
            updated_at=now,
        ),
        ProfileTrait(
            domain="project_context",
            key="unverified",
            value="should be hidden",
            confidence="unknown",
            source="inferred",
            updated_at=now,
        ),
    ]
    boundaries = [
        ContextBoundary(
            name="FamilyChannel",
            reason="Parents' channel, not user's personal project.",
            active=True,
            created_at=now,
        ),
        ContextBoundary(
            name="InactiveBoundary",
            reason="Should not appear.",
            active=False,
            created_at=now,
        ),
    ]

    assert "learning" in select_relevant_domains("How does Python OOP work?")
    guidance = compose_adaptive_guidance(
        traits,
        boundaries,
        user_message="Explain Python classes for my project.",
    )
    assert guidance is not None
    assert "concise and conversational" in guidance
    assert "learn by building small experiments" in guidance
    assert "tentatively inferred" in guidance
    assert "should be hidden" not in guidance
    assert "FamilyChannel" in guidance
    assert "InactiveBoundary" not in guidance


def test_complexity_router_triggers_for_assumptions_and_skips_simple_or_venting() -> None:
    flawed = needs_deep_critique("I heard pooling RAM over Wi-Fi gives 16 GB RAM, help me!")
    assert flawed.deep_critique is True

    simple = needs_deep_critique("Hey S.E.A.N., good evening!")
    assert simple.deep_critique is False

    venting = needs_deep_critique(
        "Everyone says I should quit, I always mess this up, just listen.",
        support_mode="listen_only",
    )
    assert venting.deep_critique is False


def test_independent_critic_parses_fenced_json_and_handles_failures() -> None:
    fenced_json = """```json
    {
      "assumptions_spotted": ["RAM can be pooled over Wi-Fi"],
      "potential_flaws": ["Network latency is orders of magnitude slower than RAM"],
      "uncertainty_points": ["Desktop CPU/GPU specs are unknown"],
      "disagreement_needed": true,
      "guidance_summary": "Correct the RAM-pooling myth clearly and suggest LAN offloading."
    }
    ```"""
    critic = IndependentCritic()
    result = asyncio.run(
        critic.analyze(
            CritiqueStubLLM(fenced_json),
            "Help me pool RAM over Wi-Fi between two 8 GB laptops.",
        )
    )
    assert result.disagreement_needed is True
    assert result.assumptions_spotted == ["RAM can be pooled over Wi-Fi"]

    formatted = format_critique_guidance(result)
    assert formatted is not None
    assert "Respect" in formatted
    assert "RAM can be pooled over Wi-Fi" in formatted

    # Graceful fallback on LLM error or bad JSON
    fallback = asyncio.run(
        critic.analyze(CritiqueStubLLM("not json", should_fail=True), "Test query")
    )
    assert fallback.disagreement_needed is False
    assert "Verify hidden assumptions" in fallback.guidance_summary


def test_adaptive_guidance_caps_large_profiles_and_balances_domains() -> None:
    now = "2026-12-11T00:00:00+00:00"
    # 60 communication traits (10 confirmed, 50 tentative) + 10 confirmed learning traits = 70
    traits = [
        ProfileTrait(
            domain="communication",
            key=f"comm_{i:02d}",
            value=f"rule {i}",
            confidence="tentatively_inferred" if i < 50 else "explicitly_confirmed",
            source="inferred" if i < 50 else "user_provided",
            updated_at=now,
        )
        for i in range(60)
    ] + [
        ProfileTrait(
            domain="learning",
            key=f"learn_{i:02d}",
            value=f"python goal {i}",
            confidence="explicitly_confirmed",
            source="user_provided",
            updated_at=now,
        )
        for i in range(10)
    ]

    guidance = compose_adaptive_guidance(
        traits,
        [],
        user_message="Explain Python classes for my project",
        max_traits=16,
    )
    assert guidance is not None
    trait_lines = [line for line in guidance.splitlines() if line.startswith("- [")]
    assert len(trait_lines) == 16
    # All 16 slots are filled by explicitly_confirmed traits balanced across both domains
    assert any("[learning]" in line for line in trait_lines)
    assert any("comm_50" in line for line in trait_lines)
    assert not any("tentatively inferred" in line for line in trait_lines)


def test_sean_seed_profile_injects_voice_cadence_and_boundaries(tmp_path: Path) -> None:
    from sean_core.memory import MemoryStore, import_profile_json

    seed_path = Path("data/user_profile_seed.json")
    store = MemoryStore(tmp_path / "voice_seed.db")
    res = import_profile_json(store, seed_path)
    assert res["traits_added"] >= 15
    assert res["boundaries_added"] >= 6

    guidance = compose_adaptive_guidance(
        store.get_profile(),
        store.list_boundaries(active_only=True),
        user_message="Dude why is my Python loop acting weird?",
    )
    assert guidance is not None
    assert "Voice cadence guide" in guidance
    assert "Wohoo!!!" in guidance
    assert "Agent Funny / Agent Bunny" in guidance
    assert "EDAC Work" in guidance
