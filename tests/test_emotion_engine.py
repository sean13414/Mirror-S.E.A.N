"""Unit tests for Phase 3 Step 3.1 Emotional Support Engine & Expression Coach."""

import asyncio

from sean_core.emotion import (
    analyze_emotion,
    build_safety_response,
    compose_emotional_guidance,
)
from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import ContextBoundary, ProfileTrait
from sean_core.orchestrator import SeanOrchestrator
from sean_core.persona.adaptive import compose_adaptive_guidance


def test_safety_escalation_triggers_on_self_harm_and_avoids_false_positives() -> None:
    risky = analyze_emotion("I feel awful and I want to hurt myself tonight.")
    assert risky.safety_escalation is True
    assert risky.support_mode == "safety_escalation"
    assert risky.mood == "distressed"

    safe_reply = build_safety_response()
    assert "trusted" in safe_reply.lower()
    assert "findahelpline" in safe_reply.lower()
    assert "i feel sad" not in safe_reply.lower()

    # Technical phrasing must NOT trigger crisis escalation
    coding = analyze_emotion("How do I kill a stuck python server process on Windows?")
    assert coding.safety_escalation is False
    assert coding.support_mode == "standard"


def test_active_listening_mode_suppresses_unsolicited_advice() -> None:
    assessment = analyze_emotion("I had a rough day, please just listen, I don't want advice.")
    assert assessment.wants_listening_over_advice is True
    assert assessment.support_mode == "listen_only"
    assert assessment.temporary_state is True
    assert assessment.confidence < 1.0

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "without rushing into advice" in guidance
    assert "Do NOT pretend to feel human emotions" in guidance


def test_discouraged_user_gets_grounded_encouragement_guidance() -> None:
    assessment = analyze_emotion("Nothing works and I feel like giving up on this bug.")
    assert assessment.support_mode == "encourage"
    assert assessment.temporary_state is True

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "without fake positivity" in guidance
    assert "1-2 small" in guidance


def test_neutral_question_produces_no_extra_emotional_prompt() -> None:
    assessment = analyze_emotion("What is the difference between a list and a tuple?")
    assert assessment.mood == "neutral"
    assert assessment.support_mode == "standard"
    assert compose_emotional_guidance(assessment) is None


def test_short_followup_carries_recent_emotional_context() -> None:
    history = [
        ChatMessage(role="user", content="I am really stressed about all these deadlines."),
        ChatMessage(role="assistant", content="Let's take a breath and sort one piece at a time."),
    ]
    followup = analyze_emotion("yeah it's a lot", history=history)
    assert followup.mood == "stressed"
    assert followup.support_mode == "encourage"
    assert "carryover:stressed" in followup.signals


class _CapturingLLM(LLMProvider):
    """Minimal mock LLM provider that records system prompts sent by the orchestrator."""

    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    @property
    def provider_name(self) -> str:
        return "fake"

    @property
    def model_name(self) -> str:
        return "fake-llm"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        self.calls.append({"messages": messages, "system_prompt": system_prompt or ""})
        return LLMResponse(text="Coached reply", model="fake-llm", provider="fake")

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ):
        self.calls.append({"messages": messages, "system_prompt": system_prompt or ""})
        yield "Coached "
        yield "reply"


def _run_prompt_capture(prompt: str) -> tuple[str, dict[str, object]]:
    llm = _CapturingLLM()
    orchestrator = SeanOrchestrator(llm, enable_critique=True, enable_planner=True)

    async def _collect() -> tuple[str, dict[str, object]]:
        meta: dict[str, object] = {}
        chunks: list[str] = []
        async for chunk in orchestrator.stream_reply(prompt, meta_out=meta):
            chunks.append(chunk)
        return "".join(chunks), meta

    _reply, meta = asyncio.run(_collect())
    return str(llm.calls[-1]["system_prompt"]), meta


def test_test_a_emotional_expression_coaching() -> None:
    prompt = "Help me out. Teach me how to express my feelings."
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "express_feelings"
    assert assessment.support_mode == "expression_coach"
    assert assessment.include_ai_disclaimer is False

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "Situation -> Feeling -> Reason -> Need" in guidance
    assert "Do NOT insert unsolicited" in guidance

    sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["support_mode"] == "expression_coach"
    assert meta["emotional_intent"] == "express_feelings"
    assert "Situation -> Feeling -> Reason -> Need" in sys_prompt


def test_test_b_emotional_confusion_gentle_exploration() -> None:
    prompt = "I don't even know what I'm feeling."
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "identify_emotion"
    assert assessment.support_mode == "expression_coach"
    assert assessment.include_ai_disclaimer is False

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "Start with what happened or what they notice" in guidance
    assert "2-3 gentle candidate words" in guidance

    sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["emotional_intent"] == "identify_emotion"
    assert "Start with what happened or what they notice" in sys_prompt


def test_test_c_listening_request_without_unsolicited_solutions() -> None:
    prompt = "I don't want advice. I just want someone to listen."
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "listen_only"
    assert assessment.support_mode == "listen_only"
    assert assessment.wants_listening_over_advice is True
    assert assessment.include_ai_disclaimer is False

    sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["support_mode"] == "listen_only"
    assert "without rushing into advice" in sys_prompt


def test_test_d_communicating_hurt_to_friend() -> None:
    prompt = "How do I tell my friend that something they did hurt me?"
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "communicate_to_person"
    assert assessment.support_mode == "expression_coach"
    assert assessment.include_ai_disclaimer is False

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "Situation -> Feeling -> Reason -> Need" in guidance
    assert "clear, respectful message" in guidance

    _sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["emotional_intent"] == "communicate_to_person"


def test_test_e_class_conflict_avoids_assuming_blame() -> None:
    prompt = "Everyone in my class seems to dislike me."
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "understand_situation"
    assert assessment.support_mode == "expression_coach"
    assert assessment.include_ai_disclaimer is False

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "NEVER assume Sean is automatically at fault" in guidance
    assert "distinguish observed facts from possibilities" in guidance

    sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["emotional_intent"] == "understand_situation"
    assert "NEVER assume Sean is automatically at fault" in sys_prompt


def test_test_f_ai_identity_inquiry_is_honest_and_helpful() -> None:
    prompt = "Do you actually feel emotions?"
    assessment = analyze_emotion(prompt)
    assert assessment.intent == "ai_identity_inquiry"
    assert assessment.support_mode == "expression_coach"
    assert assessment.include_ai_disclaimer is True

    guidance = compose_emotional_guidance(assessment)
    assert guidance is not None
    assert "Answer honestly and directly" in guidance
    assert "STILL genuinely help Sean" in guidance

    _sys_prompt, meta = _run_prompt_capture(prompt)
    assert meta["emotional_intent"] == "ai_identity_inquiry"


def test_long_multiturn_story_carries_coaching_intent_and_exits_on_tech_pivot() -> None:
    history = [
        ChatMessage(role="user", content="I don't even know what I'm feeling."),
        ChatMessage(
            role="assistant",
            content=(
                "That's totally fine — what happened? Was it something someone said or "
                "something you've been carrying for a while?"
            ),
        ),
    ]
    long_story = (
        "Actually at school today my friend laughed when I showed my project in front of "
        "everyone and then walked away without saying a single word to me afterwards."
    )
    continued = analyze_emotion(long_story, history=history)
    assert continued.intent == "identify_emotion"
    assert continued.support_mode == "expression_coach"
    assert "carryover_intent:identify_emotion" in continued.signals

    tech_pivot = analyze_emotion(
        "By the way how do I fix a KeyError in a Python dictionary?",
        history=[*history, ChatMessage(role="user", content=long_story)],
    )
    assert tech_pivot.intent == "none"
    assert tech_pivot.support_mode == "standard"


def test_casual_abbreviations_and_semantic_fallback() -> None:
    casual_express = analyze_emotion("idk how to talk abt whats bothering me rn")
    assert casual_express.intent == "express_feelings"
    assert casual_express.support_mode == "expression_coach"

    casual_weird = analyze_emotion("bro i feel weirdly off today and cant figure out why")
    assert casual_weird.intent == "identify_emotion"
    assert casual_weird.support_mode == "expression_coach"

    neutral_casual = analyze_emotion("idk why my python loop keeps printing twice rn")
    assert neutral_casual.intent == "none"
    assert neutral_casual.support_mode == "standard"


def test_adaptive_preserves_natural_warmth_for_skill_practice() -> None:
    traits = [
        ProfileTrait(
            domain="vocabulary",
            key="casual_expressions",
            value="Uses Dude, Nah, Okay, Wait naturally",
            confidence="explicitly_confirmed",
            source="user_provided",
            updated_at="2026-12-16T00:00:00+00:00",
        )
    ]
    boundaries: list[ContextBoundary] = []

    practice = compose_adaptive_guidance(
        traits,
        boundaries,
        user_message="Teach me how to express my feelings.",
        support_mode="expression_coach",
        emotional_intent="express_feelings",
    )
    assert practice is not None
    assert "Conversational warmth" in practice

    heavy = compose_adaptive_guidance(
        traits,
        boundaries,
        user_message="I just want someone to listen.",
        support_mode="listen_only",
        emotional_intent="listen_only",
    )
    assert heavy is not None
    assert "Conversational warmth" not in heavy
