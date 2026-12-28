"""Persona package combining Adaptive Profile formatting and Independent Intelligence."""

from sean_core.persona.adaptive import (
    ConversationContext,
    compose_adaptive_guidance,
    detect_conversation_mode,
    select_relevant_domains,
)
from sean_core.persona.critic import (
    CritiqueDecision,
    CritiqueResult,
    IndependentCritic,
    format_critique_guidance,
    needs_deep_critique,
)

__all__ = [
    "ConversationContext",
    "CritiqueDecision",
    "CritiqueResult",
    "IndependentCritic",
    "compose_adaptive_guidance",
    "detect_conversation_mode",
    "format_critique_guidance",
    "needs_deep_critique",
    "select_relevant_domains",
]
