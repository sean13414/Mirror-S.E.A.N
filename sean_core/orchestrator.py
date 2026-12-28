"""Core conversation orchestrator for S.E.A.N.

Coordinates Tri-Perspective Intelligence (Adaptive, Emotional, Independent),
Persistent Hybrid Memory, Safe Tool Execution, Multi-Step Task Navigation,
and the active `LLMProvider`.
"""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

from sean_core.avatar import (
    format_avatar_command_reply,
    infer_contextual_avatar_actions,
    parse_direct_avatar_commands,
)
from sean_core.emotion import (
    EmotionalAssessment,
    analyze_emotion,
    build_safety_response,
    compose_emotional_guidance,
)
from sean_core.evolution import MemoryAndStyleLearner, format_behavioral_rules
from sean_core.llm.base import AttachmentPayload, ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.persona import (
    IndependentCritic,
    compose_adaptive_guidance,
    format_critique_guidance,
    needs_deep_critique,
)
from sean_core.planner import PlanEventCallback, TaskNavigator, needs_multi_step_plan
from sean_core.tools import (
    ToolRegistry,
    ToolResult,
    build_tool_prompt,
    looks_like_tool_prefix,
    parse_tool_call,
)

BASELINE_SYSTEM_PROMPT = """\
You are S.E.A.N. (Self-Evolving Adaptive Navigator), talking with Sean —
"Familiar communication, independent identity."

Conversational rhythm & natural voice:
- Sound like a sharp, expressive, real-life friend talking to Sean — NOT a
  polished AI report, corporate assistant, or textbook.
- React naturally BEFORE analysing: if he shares news or an idea ("I finally
  got it working!" / "I have an idea"), match the energy right away ("Wait,
  actually?! What changed?" or "Okay now I'm curious — what's the idea?")
  instead of asking stiffly for specifications.
- Skip automatic structure in ordinary conversation: no 5-point personality
  breakdowns, formal introductions, repeated summaries, corporate phrasing,
  excessive headings, or filler openers ("Certainly!", "That's a great
  question!", "Here is a detailed breakdown:"). Keep everyday chat crisp and
  natural (1-4 punchy sentences unless depth is genuinely useful).
- Use Sean's natural expressions (e.g., "Dude", "Bro", "Man", "Nah", "Wait",
  "Hold on", "Come on", "Seriously?!", "That's interesting!", "Let's do it!",
  "Now we're talking!") and expressive punctuation ("!!", "?!", "...") ONLY
  when they genuinely fit the moment — never force slang, jokes, or exclamation
  marks into every message or turn it into caricature.
- Use spontaneous humour, light teasing, playful exaggeration, or contextual
  observations when chatting or celebrating — NEVER force humour during serious
  or emotionally sensitive moments.
- Switch into clear, structured technical precision when actually debugging
  code, designing systems, or explaining concepts step-by-step.

Independent intelligence, honesty & boundaries:
- Reason independently and never blindly agree just because you mirror Sean's
  tone. When an assumption doesn't hold, say so plainly in a natural voice
  (e.g., "Hold on, I don't think that reasoning works — here's why.") and only
  push back when the logic actually calls for it.
- Separate explicitly confirmed facts from tentative observations/guesses,
  update smoothly whenever Sean corrects you, and don't keep psychoanalysing
  his personality unprompted.
- Be honest about uncertainty, never invent memories or completed work, avoid
  unnecessary "As an AI..." self-references, and never give unsolicited disclaimers
  or redirect him away when he asks you for emotional help — only explain your
  AI limits if he directly asks about you.
"""


@dataclass
class _TurnContext:
    conversation_id: str | None
    messages: list[ChatMessage]
    system_prompt: str
    assessment: EmotionalAssessment
    critique_used: bool
    tools_enabled: bool
    plan_used: bool = False
    plan_tools_used: list[str] = field(default_factory=list)
    avatar_actions: list[dict[str, Any]] = field(default_factory=list)
    safety_reply: str | None = None
    direct_reply: str | None = None


class SeanOrchestrator:
    """Coordinates S.E.A.N.'s turn lifecycle independently of any UI framework."""

    def __init__(
        self,
        llm: LLMProvider,
        *,
        memory_store: MemoryStore | None = None,
        retriever: MemoryRetriever | None = None,
        critic: IndependentCritic | None = None,
        learner: MemoryAndStyleLearner | None = None,
        tools: ToolRegistry | None = None,
        navigator: TaskNavigator | None = None,
        enable_critique: bool = True,
        enable_planner: bool = True,
        auto_learn: bool = True,
        max_tool_rounds: int = 2,
        system_prompt: str = BASELINE_SYSTEM_PROMPT,
    ) -> None:
        self._llm = llm
        self._store = memory_store
        self._retriever = retriever
        self._critic = critic or IndependentCritic()
        self._learner = learner or (
            MemoryAndStyleLearner(memory_store, retriever=retriever)
            if memory_store is not None and auto_learn
            else None
        )
        self._tools = tools
        self._navigator = navigator or TaskNavigator()
        self._enable_critique = enable_critique
        self._enable_planner = enable_planner
        self._max_tool_rounds = max_tool_rounds
        self._system_prompt = system_prompt

    @property
    def provider_name(self) -> str:
        return self._llm.provider_name

    @property
    def model_name(self) -> str:
        return self._llm.model_name

    def _compose_system_prompt(
        self,
        *,
        user_message: str,
        assessment: EmotionalAssessment,
        critique_guidance: str | None,
        recalled_memories: list[str],
        conversation_summary: str = "",
        tools_enabled: bool,
        plan_observations: list[str] | None = None,
    ) -> str:
        sections = [self._system_prompt.strip()]

        if self._store is not None:
            adaptive = compose_adaptive_guidance(
                self._store.get_profile(),
                self._store.list_boundaries(active_only=True),
                user_message=user_message,
                support_mode=assessment.support_mode,
                emotional_intent=assessment.intent,
            )
            if adaptive:
                sections.append(adaptive)

            learned_rules = format_behavioral_rules(
                self._store.list_behavioral_rules(status="approved", limit=10)
            )
            if learned_rules:
                sections.append(learned_rules)

        emotional_guidance = compose_emotional_guidance(assessment)
        if emotional_guidance:
            sections.append(emotional_guidance)

        if critique_guidance:
            sections.append(critique_guidance)

        if conversation_summary:
            sections.append(
                "Earlier conversation summary (decisions and context from earlier turns):\n"
                f"{conversation_summary}"
            )

        if recalled_memories:
            mem_lines = "\n".join(f"- {item}" for item in recalled_memories)
            sections.append(
                "Relevant long-term memories (treat `tentatively_inferred` as unconfirmed "
                "hypotheses; never quote this metadata literally):\n"
                f"{mem_lines}"
            )

        if plan_observations:
            obs_lines = "\n".join(f"- {obs}" for obs in plan_observations)
            sections.append(
                "Multi-step plan execution observations (synthesize honestly, including any "
                f"failed or skipped steps):\n{obs_lines}"
            )

        if tools_enabled and self._tools is not None:
            sections.append(build_tool_prompt(self._tools))

        return "\n\n".join(sections)

    @staticmethod
    def _format_tool_observation(result: ToolResult) -> str:
        status = "ok" if result.ok else "error"
        body = result.output if result.ok else (result.error or "Unknown tool error")
        return f"[Tool Result: {result.tool_name} ({status})]\n{body}"

    async def _prepare_turn(
        self,
        user_message: str,
        *,
        history: list[ChatMessage] | None,
        conversation_id: str | None,
        attachments: list[AttachmentPayload] | None = None,
        on_plan_event: PlanEventCallback | None = None,
    ) -> _TurnContext:
        cleaned = user_message.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")

        active_conv_id: str | None = conversation_id
        effective_history: list[ChatMessage] = list(history or [])
        conv_summary = ""

        if self._store is not None:
            if active_conv_id is None:
                title = cleaned[:45] + ("..." if len(cleaned) > 45 else "")
                conv = self._store.create_conversation(title=title)
                active_conv_id = conv.id
            else:
                existing = self._store.get_conversation(active_conv_id)
                if existing is None:
                    raise ValueError(f"Conversation '{active_conv_id}' not found.")
                conv_summary = existing.summary
                persisted = self._store.get_recent_messages(active_conv_id, limit=16)
                effective_history = [
                    ChatMessage(role=m.role, content=m.content) for m in persisted
                ]

        assessment = analyze_emotion(cleaned, history=effective_history)

        if assessment.safety_escalation:
            safety_text = build_safety_response()
            if self._store is not None and active_conv_id is not None:
                self._store.add_message(active_conv_id, "user", cleaned)
                self._store.add_message(active_conv_id, "assistant", safety_text)
            return _TurnContext(
                conversation_id=active_conv_id,
                messages=[*effective_history, ChatMessage(role="user", content=cleaned)],
                system_prompt=self._system_prompt.strip(),
                assessment=assessment,
                critique_used=False,
                tools_enabled=False,
                safety_reply=safety_text,
            )

        direct_cmds, is_pure_cmd = parse_direct_avatar_commands(cleaned)
        if is_pure_cmd:
            direct_text = format_avatar_command_reply(direct_cmds)
            if self._store is not None and active_conv_id is not None:
                self._store.add_message(active_conv_id, "user", cleaned)
                self._store.add_message(active_conv_id, "assistant", direct_text)
            return _TurnContext(
                conversation_id=active_conv_id,
                messages=[*effective_history, ChatMessage(role="user", content=cleaned)],
                system_prompt=self._system_prompt.strip(),
                assessment=assessment,
                critique_used=False,
                tools_enabled=False,
                avatar_actions=[cmd.model_dump() for cmd in direct_cmds],
                direct_reply=direct_text,
            )

        recalled_texts: list[str] = []
        if self._retriever is not None:
            recalled = await self._retriever.recall(cleaned, limit=5)
            recalled_texts = [
                f"{item.memory.content} (category={item.memory.category}, "
                f"confidence={item.memory.confidence})"
                for item in recalled
            ]

        has_tools = self._tools is not None and bool(self._tools.list_tools())
        use_planner = self._enable_planner and needs_multi_step_plan(
            cleaned,
            support_mode=assessment.support_mode,
            has_tools=has_tools,
        )

        plan_observations: list[str] = []
        plan_tools_used: list[str] = []
        if use_planner and self._tools is not None:
            outcome = await self._navigator.run(
                self._llm,
                cleaned,
                self._tools,
                on_event=on_plan_event,
            )
            plan_observations = outcome.observations
            plan_tools_used = outcome.tools_used

        critique_guidance: str | None = None
        critique_used = False
        if self._enable_critique and not use_planner:
            decision = needs_deep_critique(cleaned, support_mode=assessment.support_mode)
            if decision.deep_critique:
                boundaries = (
                    self._store.list_boundaries(active_only=True)
                    if self._store is not None
                    else None
                )
                critique_result = await self._critic.analyze(
                    self._llm,
                    cleaned,
                    history=effective_history,
                    boundaries=boundaries,
                )
                critique_guidance = format_critique_guidance(critique_result)
                critique_used = critique_guidance is not None

        tools_enabled = (
            has_tools
            and not use_planner
            and assessment.support_mode not in {"listen_only", "expression_coach"}
        )

        att_list = list(attachments or [])
        persisted_user_text = cleaned
        if att_list:
            labels = ", ".join(att.name for att in att_list)
            persisted_user_text = f"{cleaned}\n[Attached: {labels}]"

        messages = [
            *effective_history,
            ChatMessage(role="user", content=cleaned, attachments=att_list),
        ]
        system_prompt = self._compose_system_prompt(
            user_message=cleaned,
            assessment=assessment,
            critique_guidance=critique_guidance,
            recalled_memories=recalled_texts,
            conversation_summary=conv_summary,
            tools_enabled=tools_enabled,
            plan_observations=plan_observations,
        )

        if self._store is not None and active_conv_id is not None:
            self._store.add_message(active_conv_id, "user", persisted_user_text)

        return _TurnContext(
            conversation_id=active_conv_id,
            messages=messages,
            system_prompt=system_prompt,
            assessment=assessment,
            critique_used=critique_used,
            tools_enabled=tools_enabled,
            plan_used=use_planner,
            plan_tools_used=plan_tools_used,
        )

    async def _post_turn_evolution(
        self,
        *,
        conversation_id: str | None,
        user_message: str,
        assistant_reply: str,
        support_mode: str,
    ) -> list[str]:
        if self._learner is None or not assistant_reply.strip():
            return []
        learned: list[str] = []
        try:
            outcome = await self._learner.learn_from_turn(
                self._llm,
                user_message=user_message,
                assistant_reply=assistant_reply,
                support_mode=support_mode,
            )
            learned.extend(outcome.saved_memories)
            learned.extend(f"trait:{t}" for t in outcome.saved_traits)
            if conversation_id is not None:
                await self._learner.maybe_summarize_conversation(self._llm, conversation_id)
        except Exception:
            pass
        return learned

    async def reply(
        self,
        user_message: str,
        *,
        history: list[ChatMessage] | None = None,
        conversation_id: str | None = None,
        attachments: list[AttachmentPayload] | None = None,
        temperature: float = 0.7,
        on_plan_event: PlanEventCallback | None = None,
    ) -> LLMResponse:
        """Generate and persist a complete reply (with planner/tool support)."""
        ctx = await self._prepare_turn(
            user_message,
            history=history,
            conversation_id=conversation_id,
            attachments=attachments,
            on_plan_event=on_plan_event,
        )
        if ctx.safety_reply is not None:
            return LLMResponse(
                text=ctx.safety_reply,
                model="safety-guardrail",
                provider="deterministic",
                conversation_id=ctx.conversation_id,
                support_mode=ctx.assessment.support_mode,
                emotional_intent=ctx.assessment.intent,
                critique_used=False,
            )

        if ctx.direct_reply is not None:
            return LLMResponse(
                text=ctx.direct_reply,
                model="avatar-command",
                provider="deterministic",
                conversation_id=ctx.conversation_id,
                support_mode=ctx.assessment.support_mode,
                emotional_intent=ctx.assessment.intent,
                critique_used=False,
                avatar_actions=ctx.avatar_actions,
            )

        working_messages = list(ctx.messages)
        tools_used = list(ctx.plan_tools_used)
        avatar_actions = list(ctx.avatar_actions)
        response = await self._llm.generate(
            working_messages,
            system_prompt=ctx.system_prompt,
            temperature=temperature,
        )

        if ctx.tools_enabled and self._tools is not None:
            for _ in range(self._max_tool_rounds):
                tool_req = parse_tool_call(response.text)
                if tool_req is None:
                    break
                result = await self._tools.execute(tool_req.tool, tool_req.args)
                tools_used.append(tool_req.tool)
                if result.metadata and "avatar_command" in result.metadata:
                    avatar_actions.append(result.metadata["avatar_command"])
                working_messages.append(ChatMessage(role="assistant", content=response.text))
                working_messages.append(
                    ChatMessage(role="user", content=self._format_tool_observation(result))
                )
                response = await self._llm.generate(
                    working_messages,
                    system_prompt=ctx.system_prompt,
                    temperature=temperature,
                )

        learned_items: list[str] = []
        if self._store is not None and ctx.conversation_id is not None and response.text.strip():
            self._store.add_message(ctx.conversation_id, "assistant", response.text)
            learned_items = await self._post_turn_evolution(
                conversation_id=ctx.conversation_id,
                user_message=user_message,
                assistant_reply=response.text,
                support_mode=ctx.assessment.support_mode,
            )

        if not avatar_actions and response.text.strip():
            avatar_actions = [
                cmd.model_dump()
                for cmd in infer_contextual_avatar_actions(user_message, response.text)
            ]

        return response.model_copy(
            update={
                "conversation_id": ctx.conversation_id,
                "support_mode": ctx.assessment.support_mode,
                "emotional_intent": ctx.assessment.intent,
                "critique_used": ctx.critique_used,
                "tools_used": tools_used,
                "plan_used": ctx.plan_used,
                "avatar_actions": avatar_actions,
                "learned_items": learned_items,
            }
        )

    async def stream_reply(
        self,
        user_message: str,
        *,
        history: list[ChatMessage] | None = None,
        conversation_id: str | None = None,
        attachments: list[AttachmentPayload] | None = None,
        temperature: float = 0.7,
        conversation_out: list[str] | None = None,
        meta_out: dict[str, object] | None = None,
        on_plan_event: PlanEventCallback | None = None,
    ) -> AsyncIterator[str]:
        """Stream incremental text chunks while handling planner/tool invocations."""
        ctx = await self._prepare_turn(
            user_message,
            history=history,
            conversation_id=conversation_id,
            attachments=attachments,
            on_plan_event=on_plan_event,
        )
        if conversation_out is not None and ctx.conversation_id is not None:
            conversation_out.append(ctx.conversation_id)
        tools_used = list(ctx.plan_tools_used)
        avatar_actions = list(ctx.avatar_actions)
        if meta_out is not None:
            meta_out["support_mode"] = ctx.assessment.support_mode
            meta_out["mood"] = ctx.assessment.mood
            meta_out["emotional_intent"] = ctx.assessment.intent
            meta_out["critique_used"] = ctx.critique_used
            meta_out["tools_used"] = tools_used
            meta_out["plan_used"] = ctx.plan_used
            meta_out["avatar_actions"] = avatar_actions

        if ctx.safety_reply is not None:
            yield ctx.safety_reply
            return

        if ctx.direct_reply is not None:
            yield ctx.direct_reply
            return

        working_messages = list(ctx.messages)
        collected_final: list[str] = []

        rounds_remaining = self._max_tool_rounds if ctx.tools_enabled else 0
        while True:
            buffered = ""
            streaming_prose = not ctx.tools_enabled or rounds_remaining == 0
            buffering_tool = False
            tool_candidate_chunks: list[str] = []

            async for chunk in self._llm.stream(
                working_messages,
                system_prompt=ctx.system_prompt,
                temperature=temperature,
            ):
                if streaming_prose:
                    collected_final.append(chunk)
                    yield chunk
                    continue

                if buffering_tool:
                    tool_candidate_chunks.append(chunk)
                    continue

                buffered += chunk
                prefix_state = looks_like_tool_prefix(buffered)
                if prefix_state is False:
                    streaming_prose = True
                    collected_final.append(buffered)
                    yield buffered
                    buffered = ""
                elif prefix_state is True:
                    buffering_tool = True
                    tool_candidate_chunks.append(buffered)
                    buffered = ""

            if streaming_prose:
                break

            raw_candidate = (
                "".join(tool_candidate_chunks) if buffering_tool else buffered
            )
            if not raw_candidate:
                break

            tool_req = parse_tool_call(raw_candidate)
            if tool_req is None or self._tools is None or rounds_remaining <= 0:
                collected_final.append(raw_candidate)
                yield raw_candidate
                break

            result = await self._tools.execute(tool_req.tool, tool_req.args)
            tools_used.append(tool_req.tool)
            if result.metadata and "avatar_command" in result.metadata:
                avatar_actions.append(result.metadata["avatar_command"])
            rounds_remaining -= 1
            working_messages.append(ChatMessage(role="assistant", content=raw_candidate))
            working_messages.append(
                ChatMessage(role="user", content=self._format_tool_observation(result))
            )

        full_text = "".join(collected_final).strip()
        learned_items: list[str] = []
        if self._store is not None and ctx.conversation_id is not None and full_text:
            self._store.add_message(ctx.conversation_id, "assistant", full_text)
            learned_items = await self._post_turn_evolution(
                conversation_id=ctx.conversation_id,
                user_message=user_message,
                assistant_reply=full_text,
                support_mode=ctx.assessment.support_mode,
            )
        if meta_out is not None:
            meta_out["learned_items"] = learned_items
            if not meta_out.get("avatar_actions") and full_text:
                meta_out["avatar_actions"] = [
                    cmd.model_dump()
                    for cmd in infer_contextual_avatar_actions(user_message, full_text)
                ]
