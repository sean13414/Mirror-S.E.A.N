"""Multi-step Task Navigator with bounded loops and tool-failure recovery."""

import inspect
import json
import re
from collections.abc import Awaitable, Callable

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.planner.models import NavigatorEvent, NavigatorOutcome, PlanStep
from sean_core.tools import ToolRegistry, build_tool_prompt, parse_tool_call

PlanEventCallback = Callable[[NavigatorEvent], Awaitable[None] | None]

_MULTI_STEP_RE = re.compile(
    r"\b("
    r"step[- ]by[- ]step|multi[- ]step|first\b.*\bthen\b|"
    r"plan\b.*\b(and|then)|research\b.*\band\b|"
    r"search\b.*\band\b|read\b.*\band\b|"
    r"check\b.*\band\b|find\b.*\band\b|"
    r"compare\b.*\band\b|analyze\b.*\band\b"
    r")\b",
    re.IGNORECASE | re.DOTALL,
)

_PLAN_SYSTEM_PROMPT = """\
You are S.E.A.N.'s Task Planner. Break the user's request into 2 to {max_steps}
concrete, sequential steps.

Return ONLY valid JSON:
{{
  "steps": [
    {{"description": "short actionable step", "suggested_tool": "tool_name_or_null"}}
  ]
}}
"""

_STEP_EXEC_PROMPT = """\
You are executing ONE step of a multi-step plan for S.E.A.N.
Either:
1. Call one tool using ONLY JSON: {{"tool": "<tool_name>", "args": {{...}}}}
2. Or mark the step finished without a tool using ONLY JSON:
   {{"step_done": true, "summary": "concise finding or result for this step"}}
"""


def needs_multi_step_plan(
    user_message: str,
    *,
    support_mode: str = "standard",
    has_tools: bool = True,
) -> bool:
    """Fast local router so simple turns skip multi-step planning overhead."""
    if not has_tools or support_mode in {"listen_only", "expression_coach", "safety_escalation"}:
        return False
    return bool(_MULTI_STEP_RE.search(user_message.strip()))


def _extract_json_block(raw_text: str) -> str:
    stripped = raw_text.strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", stripped, re.DOTALL)
    if fenced:
        return fenced.group(1)
    start = stripped.find("{")
    end = stripped.rfind("}")
    if start != -1 and end > start:
        return stripped[start : end + 1]
    return stripped


class TaskNavigator:
    """Decomposes multi-step tasks, invokes tools, recovers from errors, and tracks progress."""

    def __init__(
        self,
        *,
        max_steps: int = 5,
        max_consecutive_failures: int = 2,
    ) -> None:
        self._max_steps = max(2, max_steps)
        self._max_consecutive_failures = max(1, max_consecutive_failures)

    async def _emit(
        self,
        callback: PlanEventCallback | None,
        event: NavigatorEvent,
    ) -> None:
        if callback is None:
            return
        res = callback(event)
        if inspect.isawaitable(res):
            await res

    async def _create_plan(
        self,
        llm: LLMProvider,
        user_message: str,
        tools: ToolRegistry,
    ) -> list[PlanStep]:
        system = (
            _PLAN_SYSTEM_PROMPT.format(max_steps=self._max_steps)
            + "\n\n"
            + build_tool_prompt(tools)
        )
        try:
            response = await llm.generate(
                [ChatMessage(role="user", content=user_message)],
                system_prompt=system,
                temperature=0.2,
            )
            data = json.loads(_extract_json_block(response.text))
            raw_steps = data.get("steps", [])
            steps: list[PlanStep] = []
            for idx, item in enumerate(raw_steps[: self._max_steps], start=1):
                if not isinstance(item, dict):
                    continue
                desc = str(item.get("description", "")).strip()
                if not desc:
                    continue
                tool_name = item.get("suggested_tool")
                cleaned_tool = (
                    str(tool_name).strip()
                    if isinstance(tool_name, str) and tool_name.strip().lower() != "null"
                    else None
                )
                steps.append(
                    PlanStep(
                        step_id=idx,
                        description=desc,
                        suggested_tool=cleaned_tool,
                    )
                )
            if steps:
                return steps
        except (LLMProviderError, ValueError, TypeError):
            pass

        return [
            PlanStep(step_id=1, description="Gather necessary facts or check inputs"),
            PlanStep(step_id=2, description="Synthesize verified findings into a clear answer"),
        ]

    async def run(
        self,
        llm: LLMProvider,
        user_message: str,
        tools: ToolRegistry,
        *,
        on_event: PlanEventCallback | None = None,
    ) -> NavigatorOutcome:
        """Create and execute a bounded multi-step plan with honest failure handling."""
        steps = await self._create_plan(llm, user_message, tools)
        await self._emit(
            on_event,
            NavigatorEvent(
                type="plan",
                steps=[s.model_copy() for s in steps],
                message=f"Created {len(steps)}-step plan.",
            ),
        )

        observations: list[str] = []
        tools_used: list[str] = []
        consecutive_failures = 0

        for idx, step in enumerate(steps):
            step.status = "in_progress"
            await self._emit(
                on_event,
                NavigatorEvent(
                    type="step_start",
                    steps=[s.model_copy() for s in steps],
                    current_step_id=step.step_id,
                    message=step.description,
                ),
            )

            step_ok, note, used_tool = await self._execute_single_step(
                llm=llm,
                user_message=user_message,
                step=step,
                observations=observations,
                tools=tools,
            )
            if used_tool:
                tools_used.append(used_tool)

            if step_ok:
                step.status = "done"
                step.note = note
                observations.append(f"Step {step.step_id} ({step.description}): {note}")
                consecutive_failures = 0
                await self._emit(
                    on_event,
                    NavigatorEvent(
                        type="step_done",
                        steps=[s.model_copy() for s in steps],
                        current_step_id=step.step_id,
                        message=note,
                    ),
                )
            else:
                step.status = "failed"
                step.note = note
                observations.append(
                    f"Step {step.step_id} FAILED ({step.description}): {note}"
                )
                consecutive_failures += 1
                await self._emit(
                    on_event,
                    NavigatorEvent(
                        type="step_failed",
                        steps=[s.model_copy() for s in steps],
                        current_step_id=step.step_id,
                        message=note,
                    ),
                )
                if consecutive_failures >= self._max_consecutive_failures:
                    for remaining in steps[idx + 1 :]:
                        remaining.status = "skipped"
                        remaining.note = "Skipped after repeated step failures."
                    break

        completed = all(s.status == "done" for s in steps)
        await self._emit(
            on_event,
            NavigatorEvent(
                type="finish",
                steps=[s.model_copy() for s in steps],
                message="Plan execution finished.",
            ),
        )
        return NavigatorOutcome(
            steps=steps,
            observations=observations,
            tools_used=tools_used,
            completed=completed,
        )

    async def _execute_single_step(
        self,
        *,
        llm: LLMProvider,
        user_message: str,
        step: PlanStep,
        observations: list[str],
        tools: ToolRegistry,
    ) -> tuple[bool, str, str | None]:
        obs_text = "\n".join(f"- {obs}" for obs in observations) or "None yet."
        suggested = f"Suggested tool: {step.suggested_tool}" if step.suggested_tool else ""
        step_prompt = (
            f"Overall goal: {user_message}\n"
            f"Current step ({step.step_id}): {step.description}\n"
            f"{suggested}\n"
            f"Previous observations:\n{obs_text}"
        )
        system = _STEP_EXEC_PROMPT + "\n\n" + build_tool_prompt(tools)

        try:
            response = await llm.generate(
                [ChatMessage(role="user", content=step_prompt)],
                system_prompt=system,
                temperature=0.2,
            )
        except LLMProviderError as exc:
            return False, f"Model call failed during step: {exc}", None

        tool_req = parse_tool_call(response.text)
        if tool_req is not None:
            result = await tools.execute(tool_req.tool, tool_req.args)
            if result.ok:
                return True, result.output, tool_req.tool
            return False, result.error or "Tool failed.", tool_req.tool

        try:
            parsed = json.loads(_extract_json_block(response.text))
            if isinstance(parsed, dict) and "summary" in parsed:
                summary = str(parsed["summary"]).strip()
                if summary:
                    return True, summary, None
        except ValueError:
            pass

        cleaned = response.text.strip()
        if cleaned:
            return True, cleaned, None
        return False, "Step produced no output.", None
