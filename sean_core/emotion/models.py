"""Data models for S.E.A.N.'s Emotional Intelligence & Expression Coach Engine."""

from typing import Literal

from pydantic import BaseModel, Field

MoodLabel = Literal[
    "neutral",
    "frustrated",
    "stressed",
    "sad",
    "confused",
    "excited",
    "distressed",
]

SupportMode = Literal[
    "standard",
    "listen_only",
    "encourage",
    "reflect_and_cope",
    "clarify",
    "expression_coach",
    "safety_escalation",
]

EmotionalIntent = Literal[
    "none",
    "understand_emotion",
    "identify_emotion",
    "express_feelings",
    "communicate_to_person",
    "manage_reaction",
    "listen_only",
    "practical_advice",
    "understand_situation",
    "ai_identity_inquiry",
    "crisis_safety",
]


class EmotionalAssessment(BaseModel):
    """Structured assessment of the user's emotional intent and context for a turn.

    `temporary_state` is always True by design so fleeting emotions are never
    mistakenly saved into long-term personality traits.
    """

    mood: MoodLabel = "neutral"
    intent: EmotionalIntent = "none"
    confidence: float = Field(default=0.35, ge=0.0, le=1.0)
    support_mode: SupportMode = "standard"
    wants_listening_over_advice: bool = False
    safety_escalation: bool = False
    include_ai_disclaimer: bool = False
    temporary_state: bool = True
    signals: list[str] = Field(default_factory=list)
    uncertainty_note: str | None = None
