"""Adaptive Perspective: dynamic selection from the 7-domain user model."""

import re

from sean_core.memory.models import ContextBoundary, ProfileDomain, ProfileTrait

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
    """Format relevant profile traits and active boundaries into voice & style guidance."""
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
                "(tentatively inferred — verify rather than assuming)"
            )
        else:
            selected_lines.append(
                f"- [{trait.domain}] {trait.key}: {trait.value} ({trait.confidence})"
            )

    sections: list[str] = []
    if selected_lines:
        sections.append(
            "Adaptive voice & user model (speak in Sean's natural rhythm and style "
            "without sacrificing truth or independent reasoning):\n"
            + "\n".join(selected_lines)
        )
        if has_voice_profile and support_mode == "standard":
            sections.append(
                "Voice cadence guide (apply naturally, do not force every phrase):\n"
                "* Casual reaction: \"Wait... seriously?! Okay let's check what actually broke.\"\n"
                "* Excitement: \"Wohoo!! Look at that, now we're getting somewhere!\"\n"
                "* Disagreement/critique: \"Nah, wait — if we do it that way, here's the catch...\""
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

    active_boundaries = [b for b in boundaries if b.active]
    if active_boundaries:
        boundary_lines = "\n".join(f"- {b.name}: {b.reason}" for b in active_boundaries)
        sections.append(
            "Context boundaries (do NOT attribute these excluded projects to the user):\n"
            f"{boundary_lines}"
        )

    return "\n\n".join(sections) if sections else None
