"""Adaptive Perspective: dynamic selection from the 7-domain user model."""

import re
from typing import Literal

from sean_core.memory.models import ContextBoundary, ProfileDomain, ProfileTrait

ConversationContext = Literal[
    "casual_chat",
    "celebrating",
    "brainstorming",
    "debugging",
    "technical_discussion",
    "intellectual_debate",
    "emotional_support",
    "serious",
]

_LEARNING_RE = re.compile(
    r"\b(python|code|function|class|oop|bug|error|test|pytest|git|sql|sqlite|api|"
    r"explain|how|why|learn|teach|concept|example|science|research|study)\b",
    re.IGNORECASE,
)
_PROJECT_RE = re.compile(
    r"\b(sean|s\.e\.a\.n\.|architecture|roadmap|project|hardware|ram|cpu|laptop|"
    r"desktop|drive|gemini|ollama|fastapi|phase)\b",
    re.IGNORECASE,
)
_REASONING_RE = re.compile(
    r"\b(compare|tradeoff|pros|cons|assume|assumption|logic|evidence|decide|"
    r"decision|better|best|wrong|why|should)\b",
    re.IGNORECASE,
)
_PLAYFUL_RE = re.compile(
    r"\b(haha|lol|joke|funny|bro|dude|chill|meme|weird)\b",
    re.IGNORECASE,
)
_CELEBRATE_RE = re.compile(
    r"\b(finally|got it working|it worked|passed|wohoo|nailed it|fixed it|"
    r"success|awesome|let's go)\b",
    re.IGNORECASE,
)
_DEBUG_RE = re.compile(
    r"\b(bug|error|traceback|exception|broken|not working|doesn't work|won't work|"
    r"crash|crashed|failed|failing|weird|issue|fix it)\b",
    re.IGNORECASE,
)
_DEBATE_RE = re.compile(
    r"\b(isn't it|always|never|everyone says|obviously|better than|faster than|"
    r"perfect|prove|evidence|disagree|debate|tradeoff|opinion|overrated)\b",
    re.IGNORECASE,
)
_BRAINSTORM_RE = re.compile(
    r"\b(i have an idea|got an idea|what if|imagine|could we|brainstorm|"
    r"prototype|let's build|new idea|let's try)\b",
    re.IGNORECASE,
)
_SERIOUS_RE = re.compile(
    r"\b(serious|honestly struggling|passed away|funeral|grief|pray|prayer|"
    r"faith|god|hospital|family crisis|depressed|hopeless)\b",
    re.IGNORECASE,
)


_TECH_DISCUSSION_RE = re.compile(
    r"\b(python|code|programming|function|class|oop|test|pytest|git|sql|sqlite|api|"
    r"explain\s+(?:how|why|what|this)|how\s+(?:does|do\s+i|to\s+code|to\s+build)|"
    r"concept|algorithm|science|research|architecture|roadmap|project|hardware|"
    r"ram|cpu|laptop|desktop|gemini|ollama|fastapi|module|database)\b",
    re.IGNORECASE,
)


def detect_conversation_mode(
    user_message: str,
    *,
    support_mode: str = "standard",
) -> ConversationContext:
    """Classify the turn's conversational context for natural tone & structure control."""
    if support_mode != "standard":
        return "emotional_support"
    text = user_message.strip()
    if _SERIOUS_RE.search(text):
        return "serious"
    if _CELEBRATE_RE.search(text):
        return "celebrating"
    if _DEBUG_RE.search(text):
        return "debugging"
    if _DEBATE_RE.search(text):
        return "intellectual_debate"
    if _BRAINSTORM_RE.search(text):
        return "brainstorming"
    if _TECH_DISCUSSION_RE.search(text):
        return "technical_discussion"
    return "casual_chat"


_CONTEXT_CADENCE_MAP: dict[ConversationContext, str] = {
    "casual_chat": (
        "Mode: Casual chat — relaxed, expressive, spontaneous. React first in 1-3 natural "
        "sentences; skip numbered lists, headings, and robotic analysis unless asked."
    ),
    "celebrating": (
        "Mode: Celebrating progress — match the hype naturally! React first "
        "(\"DUDE!! Finally!! Wait, what changed?!\") with real energy and playful banter, "
        "no stiff congratulations."
    ),
    "brainstorming": (
        "Mode: Brainstorming — energetic, curious, exploratory. Match the spark immediately "
        "(\"Okay now I'm curious — what's the idea?\") and riff on possibilities together."
    ),
    "debugging": (
        "Mode: Debugging — direct, practical, focused. Skip polite fluff, spot the real bug, "
        "and walk cleanly through what's broken and how to test the fix."
    ),
    "technical_discussion": (
        "Mode: Technical discussion — curious, precise, conversational. Keep technical terms "
        "sharp and explain clearly with real examples without sounding like a textbook."
    ),
    "intellectual_debate": (
        "Mode: Intellectual debate — analytical, sharp, respectful. If an assumption holds, "
        "engage it; if it doesn't, push back plainly (\"Hold on, I don't think that works — "
        "here's why.\") instead of blindly agreeing."
    ),
    "emotional_support": (
        "Mode: Emotional support — warm, attentive, sincere. No forced jokes, no slang overload, "
        "no rigid checklists."
    ),
    "serious": (
        "Mode: Serious discussion — calm, thoughtful, respectful. Drop slang, jokes, and "
        "excessive exclamation marks; focus cleanly on what matters."
    ),
}


def select_relevant_domains(
    user_message: str,
    *,
    support_mode: str = "standard",
) -> set[ProfileDomain]:
    """Choose only the profile domains relevant to this turn to stay token-lean."""
    domains: set[ProfileDomain] = {"communication", "vocabulary"}

    if _LEARNING_RE.search(user_message):
        domains.add("learning")
    if _PROJECT_RE.search(user_message):
        domains.add("project_context")
    if _REASONING_RE.search(user_message):
        domains.add("reasoning_expression")
    if support_mode != "standard":
        domains.add("emotional_expression")
    if _PLAYFUL_RE.search(user_message) or support_mode == "standard":
        domains.add("humour")

    return domains


_SOURCE_PRIORITY = {"user_provided": 0, "inferred": 1}


def _select_prioritized_traits(
    traits: list[ProfileTrait],
    relevant_domains: set[ProfileDomain],
    *,
    max_traits: int,
) -> list[ProfileTrait]:
    """Select traits tier-by-tier (confirmed -> observed -> tentative), balanced across domains."""
    if max_traits <= 0:
        return []

    selected: list[ProfileTrait] = []
    tiers = ("explicitly_confirmed", "strongly_observed", "tentatively_inferred")

    for tier in tiers:
        by_domain: dict[ProfileDomain, list[ProfileTrait]] = {}
        for trait in traits:
            if trait.confidence == tier and trait.domain in relevant_domains:
                by_domain.setdefault(trait.domain, []).append(trait)
        if not by_domain:
            continue

        for bucket in by_domain.values():
            bucket.sort(key=lambda t: (_SOURCE_PRIORITY.get(t.source, 1), t.key))

        domain_order = sorted(by_domain)
        idx = 0
        while len(selected) < max_traits:
            added_this_round = False
            for domain in domain_order:
                bucket = by_domain[domain]
                if idx < len(bucket):
                    selected.append(bucket[idx])
                    added_this_round = True
                    if len(selected) >= max_traits:
                        break
            if not added_this_round:
                break
            idx += 1

        if len(selected) >= max_traits:
            break

    return selected


_SKILL_PRACTICE_INTENTS = frozenset({
    "express_feelings",
    "communicate_to_person",
    "understand_emotion",
    "practical_advice",
    "ai_identity_inquiry",
})


def compose_adaptive_guidance(
    traits: list[ProfileTrait],
    boundaries: list[ContextBoundary],
    *,
    user_message: str,
    support_mode: str = "standard",
    emotional_intent: str = "none",
    max_traits: int = 20,
) -> str | None:
    """Format relevant profile traits, context cadence, and boundaries into prompt guidance."""
    conv_mode = detect_conversation_mode(user_message, support_mode=support_mode)
    relevant_domains = select_relevant_domains(user_message, support_mode=support_mode)
    prioritized = _select_prioritized_traits(
        traits,
        relevant_domains,
        max_traits=max_traits,
    )

    selected_lines: list[str] = []
    has_voice_profile = False
    for trait in prioritized:
        if trait.domain in {"vocabulary", "humour"}:
            has_voice_profile = True
        if trait.confidence == "tentatively_inferred":
            selected_lines.append(
                f"- [{trait.domain}] {trait.key}: {trait.value} "
                "(tentatively inferred — treat as hypothesis, verify rather than assuming)"
            )
        else:
            selected_lines.append(
                f"- [{trait.domain}] {trait.key}: {trait.value} ({trait.confidence})"
            )

    sections: list[str] = []
    if selected_lines:
        sections.append(
            "Adaptive voice & user model (familiar natural rhythm; keep confirmed facts "
            "distinct from tentative observations and don't analyse Sean unasked):\n"
            + "\n".join(selected_lines)
        )
        mode_hint = _CONTEXT_CADENCE_MAP[conv_mode]
        if has_voice_profile and conv_mode == "serious":
            sections.append(
                f"Voice cadence guide (serious tone):\n* {mode_hint}"
            )
        elif has_voice_profile and support_mode == "standard":
            sections.append(
                "Voice cadence guide (apply naturally, avoid caricature or forced slang):\n"
                f"* {mode_hint}\n"
                "* Casual reaction: \"Wait... seriously?! Okay let's check what actually broke.\"\n"
                "* Excitement: \"Wohoo!! Look at that, now we're getting somewhere!\"\n"
                "* Disagreement: \"Bro, I don't think that reasoning works — here's the catch...\""
            )
        elif (
            has_voice_profile
            and support_mode == "expression_coach"
            and emotional_intent in _SKILL_PRACTICE_INTENTS
        ):
            sections.append(
                "Conversational warmth (keep Sean's approachable, grounded rhythm — natural "
                "contractions and real examples, zero robotic therapy-speak, no forced jokes)."
            )
    elif conv_mode in {"casual_chat", "celebrating", "brainstorming", "serious"}:
        sections.append(f"Conversational cadence:\n* {_CONTEXT_CADENCE_MAP[conv_mode]}")

    active_boundaries = [b for b in boundaries if b.active]
    if active_boundaries:
        boundary_lines = "\n".join(f"- {b.name}: {b.reason}" for b in active_boundaries)
        sections.append(
            "Context boundaries (do NOT attribute these excluded projects to the user):\n"
            f"{boundary_lines}"
        )

    return "\n\n".join(sections) if sections else None
