"""Independent Intelligence: complexity routing and structured critical review."""

import json
import re

from pydantic import BaseModel, Field

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.memory.models import ContextBoundary

_ASSUMPTION_RE = re.compile(
    r"\b(i heard|isn't it true|always|never|everyone says|obviously|"
    r"better than|faster than|best way|should i|replace|pool ram|"
    r"prove|evidence|tradeoff|pros and cons|architecture|compare|wrong)\b",
    re.IGNORECASE,
)

_CRITIQUE_SYSTEM_PROMPT = """\
You are S.E.A.N.'s internal Independent Reasoning Critic.
Analyze the user's message strictly for logic, hidden assumptions, technical feasibility,
context boundaries, and uncertainty. Do NOT draft a conversational reply.
Only set disagreement_needed=true when a premise actually fails logic, facts, or feasibility
(never invent disagreement just to sound contrarian).

Return ONLY valid JSON with these exact keys:
{
  "assumptions_spotted": ["short string", ...],
  "potential_flaws": ["short string", ...],
  "uncertainty_points": ["short string", ...],
  "disagreement_needed": true or false,
  "guidance_summary": "1-2 concise sentences telling the responder what to verify or push back on"
}
"""


class CritiqueDecision(BaseModel):
    """Result of the fast local router deciding whether deep critique is worthwhile."""

    deep_critique: bool
    reason: str


class CritiqueResult(BaseModel):
    """Structured findings from the Independent Reasoning pass."""

    assumptions_spotted: list[str] = Field(default_factory=list)
    potential_flaws: list[str] = Field(default_factory=list)
    uncertainty_points: list[str] = Field(default_factory=list)
    disagreement_needed: bool = False
    guidance_summary: str = ""


def needs_deep_critique(
    user_message: str,
    *,
    support_mode: str = "standard",
) -> CritiqueDecision:
    """Fast local heuristic router so simple turns don't waste extra API calls."""
    if support_mode in {"listen_only", "expression_coach", "safety_escalation"}:
        return CritiqueDecision(
            deep_critique=False,
            reason=f"Skipped deep critique during {support_mode} emotional support.",
        )

    cleaned = user_message.strip()
    if _ASSUMPTION_RE.search(cleaned):
        return CritiqueDecision(
            deep_critique=True,
            reason="Detected assumption, comparison, or architectural claim to verify.",
        )

    word_count = len(cleaned.split())
    if word_count >= 18 and ("?" in cleaned or re.search(r"\b(because|so|if)\b", cleaned, re.I)):
        return CritiqueDecision(
            deep_critique=True,
            reason="Multi-clause reasoning question benefits from structured verification.",
        )

    return CritiqueDecision(
        deep_critique=False,
        reason="Simple query handled cleanly in a single pass.",
    )


def _extract_json_object(raw_text: str) -> str:
    stripped = raw_text.strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", stripped, re.DOTALL)
    if fenced:
        return fenced.group(1)
    start = stripped.find("{")
    end = stripped.rfind("}")
    if start != -1 and end > start:
        return stripped[start : end + 1]
    return stripped


class IndependentCritic:
    """Runs an internal verification pass before generating S.E.A.N.'s final answer."""

    async def analyze(
        self,
        llm: LLMProvider,
        user_message: str,
        *,
        history: list[ChatMessage] | None = None,
        boundaries: list[ContextBoundary] | None = None,
    ) -> CritiqueResult:
        """Inspect assumptions, flaws, and uncertainty; never raises on parse hiccups."""
        context_lines = []
        if boundaries:
            active_names = [b.name for b in boundaries if b.active]
            if active_names:
                context_lines.append(
                    "Excluded/non-personal projects: " + ", ".join(active_names)
                )

        recent = (history or [])[-4:]
        prompt_messages = [
            *recent,
            ChatMessage(
                role="user",
                content=(
                    ("\n".join(context_lines) + "\n\n" if context_lines else "")
                    + f"Analyze this user message:\n{user_message}"
                ),
            ),
        ]

        try:
            response = await llm.generate(
                prompt_messages,
                system_prompt=_CRITIQUE_SYSTEM_PROMPT,
                temperature=0.2,
            )
            payload = json.loads(_extract_json_object(response.text))
            return CritiqueResult.model_validate(payload)
        except (LLMProviderError, ValueError, TypeError):
            return CritiqueResult(
                guidance_summary=(
                    "Verify hidden assumptions, separate facts from speculation, "
                    "and admit any uncertainty explicitly."
                )
            )


def format_critique_guidance(result: CritiqueResult) -> str | None:
    """Convert a CritiqueResult into concise guidance for the final response pass."""
    parts: list[str] = []
    if result.assumptions_spotted:
        parts.append("Assumptions spotted: " + "; ".join(result.assumptions_spotted))
    if result.potential_flaws:
        parts.append("Potential flaws/risks: " + "; ".join(result.potential_flaws))
    if result.uncertainty_points:
        parts.append("Uncertainty to state honestly: " + "; ".join(result.uncertainty_points))
    if result.disagreement_needed:
        parts.append(
            "Action: Respectfully challenge incorrect premises in S.E.A.N.'s direct, "
            "natural voice instead of lecturing or blindly agreeing."
        )
    if result.guidance_summary:
        parts.append("Synthesis note: " + result.guidance_summary)

    if not parts:
        return None
    return "Independent intelligence pre-check:\n- " + "\n- ".join(parts)
