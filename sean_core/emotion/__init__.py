"""Emotional Support Engine & Expression Coach for S.E.A.N."""

from sean_core.emotion.analyzer import (
    analyze_emotion,
    detect_emotional_intent,
    detect_safety_risk,
    wants_listening,
)
from sean_core.emotion.coach import COMMUNICATION_FRAMEWORK, compose_coaching_guidance
from sean_core.emotion.models import (
    EmotionalAssessment,
    EmotionalIntent,
    MoodLabel,
    SupportMode,
)
from sean_core.emotion.support import build_safety_response, compose_emotional_guidance

__all__ = [
    "COMMUNICATION_FRAMEWORK",
    "EmotionalAssessment",
    "EmotionalIntent",
    "MoodLabel",
    "SupportMode",
    "analyze_emotion",
    "build_safety_response",
    "compose_coaching_guidance",
    "compose_emotional_guidance",
    "detect_emotional_intent",
    "detect_safety_risk",
    "wants_listening",
]
