"""Persona package combining Adaptive Profile formatting and Independent Intelligence."""

from sean_core.persona.adaptive import compose_adaptive_guidance, select_relevant_domains
from sean_core.persona.critic import (
    CritiqueDecision,
    CritiqueResult,
    IndependentCritic,
    format_critique_guidance,
    needs_deep_critique,
)

__all__ = [
    "CritiqueDecision",
    "CritiqueResult",
    "IndependentCritic",
    "compose_adaptive_guidance",
    "format_critique_guidance",
    "needs_deep_critique",
    "select_relevant_domains",
]
