"""Automatic memory/style learning and rolling conversation summarization."""

import json
import re
from dataclasses import dataclass, field

from sean_core.evolution.reflector import _extract_json_object, _jaccard, _tokenize
from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.memory import MemoryRetriever, MemoryStore, ProfileDomain

_VALID_DOMAINS: frozenset[str] = frozenset({
    "vocabulary",
    "communication",
    "reasoning_expression",
    "emotional_expression",
    "humour",
    "learning",
    "project_context",
})

_LEARNABLE_SIGNAL_RE = re.compile(
    r"\b("
    r"remember|don't forget|my goal|i want to|i'm working on|i am working on|"
    r"my project|i prefer|i like when|i hate when|keep replies|explain .* with|"
    r"i already know|stop explaining|call me|i'm building|i am building|"
    r"my favorite|my favourite|next week|this weekend|my trip|for school|"
    r"for my science|i learn best"
    r")\b",
    re.IGNORECASE,
)

_EXPLICIT_REMEMBER_RE = re.compile(
    r"(?:^|\b)(?:remember(?:\s+that)?|don'?t forget(?:\s+that)?|note that)\s+(.+)",
    re.IGNORECASE,
)

_EXTRACT_SYSTEM_PROMPT = """\
You are S.E.A.N.'s Auto-Memory & Style Learner.
Given a user message (and S.E.A.N.'s reply), extract ONLY genuinely useful, durable
personal memories, goals/projects, or communication/learning style traits belonging
to Sean himself.

Rules:
- Return ONLY valid JSON:
  {
    "memories": [{"content": "...", "category": "general|learning|project|goal|preference"}],
    "traits": [{"domain": "communication|learning|project_context|vocabulary|reasoning_expression",
                "key": "short_snake_key", "value": "concise description"}]
  }
- Do NOT extract temporary moods, generic trivia questions, or projects/topics matching
  any excluded Context Boundary below.
- If nothing durable should be saved, return {"memories": [], "traits": []}.
"""

_SUMMARIZE_SYSTEM_PROMPT = """\
Summarize the older portion of this conversation between Sean and S.E.A.N. into
4-6 concise bullet points (under 130 words total). Capture decisions made, coding/project
context, goals, and key emotional/personal context so later turns stay consistent.
Do not invent facts. Output plain bullet points only.
"""


@dataclass(slots=True)
class LearningResult:
    """Items saved or skipped after inspecting one conversation turn."""

    saved_memories: list[str] = field(default_factory=list)
    saved_traits: list[str] = field(default_factory=list)
    skipped_reasons: list[str] = field(default_factory=list)


def has_learnable_signal(user_message: str) -> bool:
    """Fast local gate so simple queries never spend extra LLM calls."""
    cleaned = user_message.strip()
    if len(cleaned) < 12:
        return False
    return bool(_LEARNABLE_SIGNAL_RE.search(cleaned))


class MemoryAndStyleLearner:
    """Proposes & persists safe, boundary-checked memories, traits, and thread summaries."""

    def __init__(
        self,
        store: MemoryStore,
        retriever: MemoryRetriever | None = None,
    ) -> None:
        self._store = store
        self._retriever = retriever

    def _hits_boundary(self, text: str) -> str | None:
        lower = text.lower()
        for boundary in self._store.list_boundaries(active_only=True):
            name_low = boundary.name.strip().lower()
            if not name_low:
                continue
            parts = [p.strip() for p in re.split(r"[/,]", name_low) if len(p.strip()) >= 3]
            if name_low in lower or any(p in lower for p in parts):
                return boundary.name
        return None

    def _is_duplicate_memory(self, candidate: str) -> bool:
        cand_tokens = _tokenize(candidate)
        if not cand_tokens:
            return True
        for existing in self._store.list_memories(limit=60):
            if _jaccard(cand_tokens, _tokenize(existing.content)) >= 0.65:
                return True
        return False

    async def _extract_with_llm(
        self,
        llm: LLMProvider,
        user_message: str,
        assistant_reply: str,
    ) -> dict[str, object] | None:
        bounds = [b.name for b in self._store.list_boundaries(active_only=True)]
        bound_line = f"Excluded Context Boundaries: {', '.join(bounds)}" if bounds else ""
        prompt = (
            f"{bound_line}\n\n"
            f"User: {user_message}\n"
            f"Assistant: {assistant_reply[:600]}"
        ).strip()
        try:
            res = await llm.generate(
                [ChatMessage(role="user", content=prompt)],
                system_prompt=_EXTRACT_SYSTEM_PROMPT,
                temperature=0.1,
            )
            parsed = json.loads(_extract_json_object(res.text))
            return parsed if isinstance(parsed, dict) else None
        except (LLMProviderError, json.JSONDecodeError, ValueError):
            return None

    def _deterministic_fallback(self, user_message: str) -> dict[str, object]:
        memories: list[dict[str, str]] = []
        traits: list[dict[str, str]] = []
        match = _EXPLICIT_REMEMBER_RE.search(user_message.strip())
        if match:
            fact = match.group(1).strip().rstrip(".")
            if len(fact) >= 6:
                memories.append({"content": fact[:220], "category": "preference"})
        if re.search(r"\b(keep replies|shorter replies|be brief|concise)\b", user_message, re.I):
            traits.append(
                {
                    "domain": "communication",
                    "key": "reply_length_preference",
                    "value": "Prefers shorter, concise replies without filler",
                }
            )
        return {"memories": memories, "traits": traits}

    async def learn_from_turn(
        self,
        llm: LLMProvider | None,
        *,
        user_message: str,
        assistant_reply: str,
        support_mode: str = "standard",
    ) -> LearningResult:
        """Extract durable facts/traits safely without overwriting confirmed user data."""
        result = LearningResult()
        if support_mode in {"listen_only", "safety_escalation"}:
            return result
        if not has_learnable_signal(user_message):
            return result

        boundary_hit = self._hits_boundary(user_message)
        if boundary_hit:
            result.skipped_reasons.append(f"boundary:{boundary_hit}")
            return result

        extracted: dict[str, object] | None = None
        if llm is not None:
            extracted = await self._extract_with_llm(llm, user_message, assistant_reply)
        if extracted is None:
            extracted = self._deterministic_fallback(user_message)

        existing_traits = {(t.domain, t.key): t for t in self._store.get_profile()}

        raw_memories = extracted.get("memories")
        if isinstance(raw_memories, list):
            for entry in raw_memories[:2]:
                if not isinstance(entry, dict):
                    continue
                content = str(entry.get("content", "")).strip()
                category = str(entry.get("category", "general")).strip() or "general"
                if len(content) < 6 or self._hits_boundary(content):
                    continue
                if self._is_duplicate_memory(content):
                    result.skipped_reasons.append("duplicate_memory")
                    continue
                if self._retriever is not None:
                    await self._retriever.save_memory(
                        content,
                        category=category,
                        source="inferred",
                        confidence="tentatively_inferred",
                    )
                else:
                    self._store.add_memory(
                        content,
                        category=category,
                        source="inferred",
                        confidence="tentatively_inferred",
                    )
                result.saved_memories.append(content)

        raw_traits = extracted.get("traits")
        if isinstance(raw_traits, list):
            for entry in raw_traits[:2]:
                if not isinstance(entry, dict):
                    continue
                domain = str(entry.get("domain", "")).strip()
                key = re.sub(r"[^a-z0-9_]+", "_", str(entry.get("key", "")).lower()).strip("_")
                value = str(entry.get("value", "")).strip()
                if domain not in _VALID_DOMAINS or not key or len(value) < 4:
                    continue
                if self._hits_boundary(value):
                    continue
                current = existing_traits.get((domain, key))
                if current is not None and (
                    current.source == "user_provided"
                    or current.confidence == "explicitly_confirmed"
                ):
                    result.skipped_reasons.append(f"protected_trait:{domain}.{key}")
                    continue
                typed_domain: ProfileDomain = domain  # type: ignore[assignment]
                self._store.upsert_trait(
                    typed_domain,
                    key,
                    value[:220],
                    confidence="tentatively_inferred",
                    source="inferred",
                )
                result.saved_traits.append(f"{domain}.{key}")

        return result

    async def maybe_summarize_conversation(
        self,
        llm: LLMProvider | None,
        conversation_id: str,
        *,
        keep_recent: int = 14,
        trigger_total: int = 20,
        min_batch: int = 6,
    ) -> str | None:
        """Compress older turns outside the recent window into a rolling SQLite summary."""
        total = self._store.count_messages(conversation_id)
        if total <= trigger_total:
            return None

        target_covered = max(0, total - keep_recent)
        conv = self._store.get_conversation(conversation_id)
        if conv is None or target_covered - conv.summarized_message_count < min_batch:
            return None

        slice_msgs = self._store.get_messages_slice(
            conversation_id,
            offset=conv.summarized_message_count,
            limit=target_covered - conv.summarized_message_count,
        )
        if not slice_msgs:
            return None

        transcript = "\n".join(
            f"{m.role.upper()}: {m.content[:320]}" for m in slice_msgs
        )
        prompt = (
            f"Existing earlier summary:\n{conv.summary or '(none)'}\n\n"
            f"Newly aged-out messages:\n{transcript}"
        )

        new_summary = ""
        if llm is not None:
            try:
                res = await llm.generate(
                    [ChatMessage(role="user", content=prompt)],
                    system_prompt=_SUMMARIZE_SYSTEM_PROMPT,
                    temperature=0.2,
                )
                new_summary = res.text.strip()
            except LLMProviderError:
                new_summary = ""

        if not new_summary:
            snippets = [
                f"- {m.role}: {m.content.splitlines()[0][:100]}"
                for m in slice_msgs[-6:]
            ]
            combined = f"{conv.summary}\n" + "\n".join(snippets) if conv.summary else "\n".join(
                snippets
            )
            new_summary = combined.strip()[:900]

        self._store.update_conversation_summary(conversation_id, new_summary, target_covered)
        return new_summary
