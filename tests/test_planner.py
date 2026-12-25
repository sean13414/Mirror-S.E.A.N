"""Unit and integration tests for Phase 5 Multi-Step Task Navigator."""

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.orchestrator import SeanOrchestrator
from sean_core.planner import NavigatorEvent, TaskNavigator, needs_multi_step_plan
from sean_core.tools import (
    ToolRegistry,
    make_calculator_tool,
    make_workspace_reader_tool,
)


class PlannerFakeLLM(LLMProvider):
    """Simulates plan creation, tool-using steps, and final synthesis."""

    def __init__(self, *, scenario: str = "happy") -> None:
        self.scenario = scenario
        self.step_calls = 0

    @property
    def provider_name(self) -> str:
        return "fake-planner"

    @property
    def model_name(self) -> str:
        return "fake-planner-1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        sys_text = system_prompt or ""
        if "Task Planner" in sys_text:
            if self.scenario == "breaker":
                steps = [
                    {"description": "Read missing file 1", "suggested_tool": "read_workspace_file"},
                    {"description": "Read missing file 2", "suggested_tool": "read_workspace_file"},
                    {"description": "Final summary", "suggested_tool": None},
                ]
            elif self.scenario == "partial_fail":
                steps = [
                    {"description": "Read missing notes", "suggested_tool": "read_workspace_file"},
                    {"description": "Compute backup math", "suggested_tool": "calculate"},
                ]
            else:
                steps = [
                    {"description": "Read notes file", "suggested_tool": "read_workspace_file"},
                    {"description": "Compute result", "suggested_tool": "calculate"},
                ]
            return LLMResponse(
                text=json.dumps({"steps": steps}),
                model=self.model_name,
                provider=self.provider_name,
            )

        if "executing ONE step" in sys_text:
            self.step_calls += 1
            if self.scenario == "breaker":
                return LLMResponse(
                    text=json.dumps(
                        {
                            "tool": "read_workspace_file",
                            "args": {"relative_path": f"missing_{self.step_calls}.txt"},
                        }
                    ),
                    model=self.model_name,
                    provider=self.provider_name,
                )
            if self.scenario == "partial_fail":
                if self.step_calls == 1:
                    return LLMResponse(
                        text=json.dumps(
                            {
                                "tool": "read_workspace_file",
                                "args": {"relative_path": "nope.txt"},
                            }
                        ),
                        model=self.model_name,
                        provider=self.provider_name,
                    )
                return LLMResponse(
                    text=json.dumps({"tool": "calculate", "args": {"expression": "6 * 7"}}),
                    model=self.model_name,
                    provider=self.provider_name,
                )
            # Happy path
            if self.step_calls == 1:
                return LLMResponse(
                    text=json.dumps(
                        {
                            "tool": "read_workspace_file",
                            "args": {"relative_path": "notes.txt"},
                        }
                    ),
                    model=self.model_name,
                    provider=self.provider_name,
                )
            return LLMResponse(
                text=json.dumps({"tool": "calculate", "args": {"expression": "10 + 5"}}),
                model=self.model_name,
                provider=self.provider_name,
            )

        return LLMResponse(
            text="Synthesized multi-step final answer.",
            model=self.model_name,
            provider=self.provider_name,
        )

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        yield "Synthesized "
        yield "multi-step final answer."


def _build_registry(tmp_path: Path) -> ToolRegistry:
    ws = tmp_path / "ws"
    ws.mkdir(exist_ok=True)
    (ws / "notes.txt").write_text("value=10", encoding="utf-8")
    registry = ToolRegistry()
    registry.register(make_workspace_reader_tool(ws))
    registry.register(make_calculator_tool())
    return registry


def test_multi_step_router_respects_intent_and_boundaries() -> None:
    assert needs_multi_step_plan("First read notes.txt and then calculate 10 + 5") is True
    assert needs_multi_step_plan("Research Python 3.14 and summarize key changes") is True
    assert needs_multi_step_plan("Hey, how are you?") is False
    assert (
        needs_multi_step_plan(
            "First hear me out and then don't fix anything",
            support_mode="listen_only",
        )
        is False
    )
    assert needs_multi_step_plan("First read notes and then compute", has_tools=False) is False


def test_task_navigator_happy_path_and_live_events(tmp_path: Path) -> None:
    registry = _build_registry(tmp_path)
    navigator = TaskNavigator(max_steps=4)
    events: list[NavigatorEvent] = []

    outcome = asyncio.run(
        navigator.run(
            PlannerFakeLLM(scenario="happy"),
            "First read notes.txt and then calculate 10 + 5",
            registry,
            on_event=events.append,
        )
    )

    assert outcome.completed is True
    assert outcome.tools_used == ["read_workspace_file", "calculate"]
    assert [s.status for s in outcome.steps] == ["done", "done"]
    assert [e.type for e in events] == [
        "plan",
        "step_start",
        "step_done",
        "step_start",
        "step_done",
        "finish",
    ]


def test_task_navigator_recovers_from_partial_failure_and_circuit_breaks(tmp_path: Path) -> None:
    registry = _build_registry(tmp_path)
    navigator = TaskNavigator(max_steps=5, max_consecutive_failures=2)

    partial = asyncio.run(
        navigator.run(
            PlannerFakeLLM(scenario="partial_fail"),
            "First read missing file and then compute 6 * 7",
            registry,
        )
    )
    assert partial.completed is False
    assert [s.status for s in partial.steps] == ["failed", "done"]
    assert "FAILED" in partial.observations[0]
    assert "42" in partial.observations[1]

    broken = asyncio.run(
        navigator.run(
            PlannerFakeLLM(scenario="breaker"),
            "First read missing files and then summarize",
            registry,
        )
    )
    assert broken.completed is False
    assert [s.status for s in broken.steps] == ["failed", "failed", "skipped"]


def test_orchestrator_and_web_stream_emit_live_plan_events(tmp_path: Path) -> None:
    registry = _build_registry(tmp_path)
    store = MemoryStore(tmp_path / "plan.db")
    retriever = MemoryRetriever(store)
    orchestrator = SeanOrchestrator(
        PlannerFakeLLM(scenario="happy"),
        memory_store=store,
        retriever=retriever,
        tools=registry,
        enable_critique=False,
    )
    settings = Settings(_env_file=None, data_dir=tmp_path)
    client = TestClient(
        create_app(
            settings=settings,
            orchestrator=orchestrator,
            memory_store=store,
            retriever=retriever,
            tools=registry,
        )
    )

    res = client.post(
        "/api/chat",
        json={"message": "First read notes.txt and then compute 10 + 5"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["plan_used"] is True
    assert body["tools_used"] == ["read_workspace_file", "calculate"]

    stream_res = client.post(
        "/api/chat/stream",
        json={"message": "First read notes.txt and then compute 10 + 5"},
    )
    assert stream_res.status_code == 200
    events = [
        json.loads(line.removeprefix("data: "))
        for line in stream_res.text.splitlines()
        if line.startswith("data: ")
    ]
    plan_events = [e["plan_event"] for e in events if "plan_event" in e]
    assert len(plan_events) >= 4
    assert plan_events[0]["type"] == "plan"
    assert plan_events[-1]["type"] == "finish"
    deltas = "".join(e["delta"] for e in events if "delta" in e)
    assert deltas == "Synthesized multi-step final answer."
