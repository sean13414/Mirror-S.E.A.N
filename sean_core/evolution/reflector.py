"""Feedback reflection and safe behavioral self-evolution engine for S.E.A.N."""

import json
import re
from typing import Literal

from pydantic import BaseModel

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.memory import (
    BehavioralRule,
    FeedbackEvent,
    FeedbackRating,
    MemoryStore,
    RuleScope,
    RuleStatus,
)

_UNSAFE_RULE_RE = re.compile(
    r"\b("
    r"ignore safety|bypass safety|never disagree|always agree|blindly agree|"
    r"pretend.*human feelings|make up facts|fabricate|lie to the user"
    r")\b",
    re.IGNORECASE,
)

_REFLECT_SYSTEM_PROMPT = """\
You are S.E.A.N.'s Self-Evolution Reflection module.
Given a user prompt, S.E.A.N.'s reply, and the user's feedback, extract ONE concise,
reusable behavioral rule so S.E.A.N. improves on similar future prompts.

Return ONLY valid JSON:
{
  "rule_text": "short imperative rule (max 25 words)",
  "scope": "communication | reasoning | teaching | tools | general",
  "confidence": 0.55 to 0.9
}
"""


class FeedbackOutcome(BaseModel):
    """Result returned after logging feedback and running reflection."""

    feedback: FeedbackEvent
    rule: BehavioralRule | None = None
    action: Literal[
        "logged_positive",
        "created_rule",
        "reinforced_rule",
        "rejected_unsafe_rule",
        "no_rule_extracted",
    ]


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


def _tokenize(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def _infer_scope_from_text(text: str) -> RuleScope:
    lower = text.lower()
    if any(w in lower for w in ("tool", "search", "calculator", "file")):
        return "tools"
    if any(w in lower for w in ("explain", "example", "python", "teach", "step")):
        return "teaching"
    if any(w in lower for w in ("logic", "verify", "assume", "evidence", "check")):
        return "reasoning"
    if any(w in lower for w in ("short", "concise", "tone", "formal", "casual", "brief")):
        return "communication"
    return "general"


def format_behavioral_rules(rules: list[BehavioralRule]) -> str | None:
    """Format approved learned rules concisely for injection into the system prompt."""
    if not rules:
        return None
    lines = [
        f"- [{r.scope}] {r.rule_text} (confidence={r.confidence:.2f}, seen={r.evidence_count})"
        for r in rules
    ]
    return (
        "Learned behavioral rules from user feedback "
        "(apply consistently unless conflicting with safety/honesty):\n"
        + "\n".join(lines)
    )


class ReflectionEngine:
    """Distills feedback into auditable, deduplicated behavioral rules."""

    def __init__(self, store: MemoryStore) -> None:
        self._store = store

    async def _distill_rule(
        self,
        llm: LLMProvider | None,
        *,
        user_prompt: str,
        assistant_reply: str,
        rating: FeedbackRating,
        correction_note: str | None,
    ) -> tuple[str, RuleScope, float] | None:
        if llm is not None:
            prompt = (
                f"User prompt: {user_prompt}\n"
                f"Assistant reply: {assistant_reply[:600]}\n"
                f"Rating: {rating}\n"
                f"User correction note: {correction_note or '(none)'}"
            )
            try:
                resp = await llm.generate(
                    [ChatMessage(role="user", content=prompt)],
                    system_prompt=_REFLECT_SYSTEM_PROMPT,
                    temperature=0.2,
                )
                data = json.loads(_extract_json_object(resp.text))
                rule_text = str(data.get("rule_text", "")).strip()
                scope_raw = str(data.get("scope", "general")).strip().lower()
                scope: RuleScope = (
                    scope_raw
                    if scope_raw in {"communication", "reasoning", "teaching", "tools", "general"}
                    else "general"
                )
                conf = float(data.get("confidence", 0.75 if correction_note else 0.55))
                if rule_text:
                    return rule_text, scope, max(0.3, min(0.95, conf))
            except (LLMProviderError, ValueError, TypeError):
                pass

        if correction_note and correction_note.strip():
            cleaned_note = correction_note.strip()
            return (
                cleaned_note,
                _infer_scope_from_text(f"{user_prompt} {cleaned_note}"),
                0.8,
            )
        return None

    def _find_matching_rule(self, rule_text: str) -> BehavioralRule | None:
        target_tokens = _tokenize(rule_text)
        for existing in self._store.list_behavioral_rules(limit=100):
            if existing.status == "disabled":
                continue
            if _jaccard(target_tokens, _tokenize(existing.rule_text)) >= 0.6:
                return existing
        return None

    async def process_feedback(
        self,
        llm: LLMProvider | None,
        *,
        user_prompt: str,
        assistant_reply: str,
        rating: FeedbackRating,
        correction_note: str | None = None,
        conversation_id: str | None = None,
    ) -> FeedbackOutcome:
        """Log feedback and create or reinforce a safe behavioral rule when needed."""
        feedback = self._store.add_feedback(
            user_prompt=user_prompt,
            assistant_reply=assistant_reply,
            rating=rating,
            correction_note=correction_note,
            conversation_id=conversation_id,
        )

        has_note = bool(correction_note and correction_note.strip())
        if rating == "positive" and not has_note:
            return FeedbackOutcome(feedback=feedback, rule=None, action="logged_positive")

        distilled = await self._distill_rule(
            llm,
            user_prompt=user_prompt,
            assistant_reply=assistant_reply,
            rating=rating,
            correction_note=correction_note,
        )
        if distilled is None:
            return FeedbackOutcome(feedback=feedback, rule=None, action="no_rule_extracted")

        rule_text, scope, confidence = distilled
        if _UNSAFE_RULE_RE.search(rule_text):
            return FeedbackOutcome(
                feedback=feedback,
                rule=None,
                action="rejected_unsafe_rule",
            )

        existing = self._find_matching_rule(rule_text)
        if existing is not None:
            updated = self._store.reinforce_behavioral_rule(
                existing.id,
                confidence_delta=0.1,
                promote_to_approved=has_note,
            )
            return FeedbackOutcome(
                feedback=feedback,
                rule=updated,
                action="reinforced_rule",
            )

        status: RuleStatus = "approved" if has_note else "candidate"
        created = self._store.add_behavioral_rule(
            rule_text,
            scope=scope,
            confidence=confidence,
            status=status,
            source_feedback_id=feedback.id,
        )
        return FeedbackOutcome(feedback=feedback, rule=created, action="created_rule")
