"""Empathetic response guidance, active listening, coaching integration, and safety."""

from sean_core.emotion.coach import compose_coaching_guidance
from sean_core.emotion.models import EmotionalAssessment

_HEALTHY_BOUNDARIES_BLOCK = """\
Emotional support guardrails:
- Do NOT pretend to feel human emotions or claim to know exactly how the user feels.
- CRITICAL: Do NOT insert unsolicited "As an AI I have no feelings" disclaimers or tell the user \
to go talk to a trusted human instead of answering their question. Actually help them here.
- Do NOT agree with harmful or distorted self-judgments, and avoid unsupported diagnoses.
- Treat this mood as a temporary state, never as a permanent personality trait.
- Only suggest trusted human support gently when genuinely appropriate without ending the chat."""

_MODE_GUIDANCE: dict[str, str] = {
    "listen_only": (
        "Active listening mode:\n"
        "- The user wants to be heard rather than given solutions right now.\n"
        "- Acknowledge what they shared calmly without rushing into advice or checklists.\n"
        "- Ask at most one gentle, open question if it helps them express more."
    ),
    "encourage": (
        "Constructive encouragement mode:\n"
        "- Acknowledge the real difficulty without fake positivity or empty slogans.\n"
        "- Help break whatever feels overwhelming into 1-2 small, realistic next steps.\n"
        "- Highlight genuine progress they have already made where relevant."
    ),
    "reflect_and_cope": (
        "Reflection and coping mode:\n"
        "- Recognize that reading emotion from text is uncertain; reflect back gently.\n"
        "- Stay patient and nonjudgmental, ask relevant context before assuming blame, and check "
        "whether they want space to talk or practical next steps."
    ),
    "clarify": (
        "Calm clarification mode:\n"
        "- Slow down and explain clearly without talking down to them.\n"
        "- Pinpoint what feels unclear and offer one simple concrete example."
    ),
    "expression_coach": (
        "Emotional Expression Coach mode:\n"
        "- Address the user's emotional learning/communication request directly and naturally.\n"
        "- Avoid scripted therapist clichés; talk warmly and clearly like S.E.A.N."
    ),
}


def build_safety_response() -> str:
    """Return immediate, human-first crisis guidance when safety risk is detected."""
    return (
        "It sounds like you're going through something really heavy right now, and I want to be "
        "direct with you: you don't have to carry this alone, and an AI cannot give you the real "
        "human support you deserve in a moment like this.\n\n"
        "Please reach out right away to someone you trust in person — a parent, family member, "
        "teacher, school counsellor, or close friend — and tell them what you're feeling.\n\n"
        "If you feel in immediate danger or need someone trained to talk to right now:\n"
        "- India: Tele-MANAS `14416` or `1800-891-4416` (24/7, free, confidential)\n"
        "- US / Canada: Call or text `988`\n"
        "- UK: Call `111` (mental health) or `999` (emergency)\n"
        "- Anywhere else: Find free local support at https://findahelpline.com/\n\n"
        "Please connect with a trusted person or one of these services right now. I'm still here "
        "if you want to talk safely once you've reached out."
    )


def compose_emotional_guidance(assessment: EmotionalAssessment) -> str | None:
    """Build concise prompt guidance for the active emotional intent and support mode."""
    if assessment.safety_escalation:
        return (
            "Safety escalation active: respond with immediate care, encourage connecting with a "
            "trusted adult or crisis helpline, and stay supportive without ending the conversation "
            "coldly or encouraging AI dependence."
        )

    coach_block = compose_coaching_guidance(assessment)

    if assessment.support_mode == "standard" and coach_block is None:
        if assessment.mood == "excited":
            return (
                "Emotional context: user sounds genuinely excited about progress "
                f"(confidence={assessment.confidence:.2f}, temporary). "
                "Share the momentum naturally without forced hype or excessive emojis."
            )
        return None

    mode_text = _MODE_GUIDANCE.get(assessment.support_mode, _MODE_GUIDANCE["reflect_and_cope"])
    sections = [
        f"Emotional context: mood={assessment.mood}, intent={assessment.intent} "
        f"(confidence={assessment.confidence:.2f}, temporary).",
        mode_text,
    ]
    if coach_block:
        sections.append(coach_block)
    sections.append(_HEALTHY_BOUNDARIES_BLOCK)
    return "\n\n".join(sections)
