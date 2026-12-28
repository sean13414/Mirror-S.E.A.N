"""Tests for chat-driven 3D avatar actions: parser, tool, orchestrator, and web API."""

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.avatar import (
    AvatarCommand,
    format_avatar_command_reply,
    infer_contextual_avatar_actions,
    parse_direct_avatar_commands,
)
from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.orchestrator import SeanOrchestrator
from sean_core.tools import ToolRegistry, create_default_registry, make_avatar_action_tool


class AvatarToolFakeLLM(LLMProvider):
    """Fake LLM that either raises if called or triggers avatar_action via tool loop."""

    def __init__(self, *, mode: str = "forbid", reply_text: str = "Done!") -> None:
        self.mode = mode
        self.reply_text = reply_text
        self.calls: list[list[ChatMessage]] = []

    @property
    def provider_name(self) -> str:
        return "fake-avatar"

    @property
    def model_name(self) -> str:
        return "fake-avatar-1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        if self.mode == "forbid":
            raise AssertionError("LLM generate should not be called on fast-path commands")
        self.calls.append(messages)
        if self.mode == "tool_wave" and len(self.calls) == 1:
            return LLMResponse(
                text='{"tool": "avatar_action", "args": {"action": "wave", "say": "Hey there!"}}',
                model=self.model_name,
                provider=self.provider_name,
            )
        return LLMResponse(
            text=self.reply_text,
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
        if self.mode == "forbid":
            raise AssertionError("LLM stream should not be called on fast-path commands")
        self.calls.append(messages)
        if self.mode == "tool_wave" and len(self.calls) == 1:
            yield '{"tool": "avatar_action", '
            yield '"args": {"action": "wave", "say": "Hey there!"}}'
            return
        yield self.reply_text


def test_direct_avatar_command_parser() -> None:
    cmds, is_pure = parse_direct_avatar_commands("jump")
    assert is_pure is True
    assert [c.action for c in cmds] == ["jump"]

    cmds, is_pure = parse_direct_avatar_commands("say hi and wave to me")
    assert is_pure is True
    assert len(cmds) == 1
    assert cmds[0].action == "wave"
    assert cmds[0].say == "Hi!"
    assert "Hi!" in format_avatar_command_reply(cmds)

    cmds, is_pure = parse_direct_avatar_commands("jump and spin")
    assert is_pure is True
    assert [c.action for c in cmds] == ["jump", "spin"]

    cmds, is_pure = parse_direct_avatar_commands("do a backflip")
    assert is_pure is True
    assert [c.action for c in cmds] == ["backflip"]

    cmds, is_pure = parse_direct_avatar_commands("sleep")
    assert is_pure is True
    assert [c.action for c in cmds] == ["sleep"]
    assert format_avatar_command_reply(cmds) == "Bzzz.."

    cmds, is_pure = parse_direct_avatar_commands("roll on the ground")
    assert is_pure is True
    assert [c.action for c in cmds] == ["roll"]

    cmds, is_pure = parse_direct_avatar_commands("do a handstand")
    assert is_pure is True
    assert cmds[0].action == "custom"
    assert cmds[0].payload["motion"]["posture"] == "upside_down"

    # Questions and normal workspace requests must NOT hijack as direct commands
    assert parse_direct_avatar_commands("What is a backflip?") == ([], False)
    assert parse_direct_avatar_commands("Read pyproject.toml") == ([], False)
    assert parse_direct_avatar_commands("How do I make him jump in Python?") == ([], False)


def test_avatar_action_tool_and_default_registry(tmp_path: Path) -> None:
    registry = ToolRegistry()
    registry.register(make_avatar_action_tool())
    result = asyncio.run(
        registry.execute(
            "avatar_action",
            {"action": "celebrate", "say": "Woohoo!", "duration_seconds": 3.0},
        )
    )
    assert result.ok is True
    assert result.metadata is not None
    cmd = AvatarCommand(**result.metadata["avatar_command"])
    assert cmd.action == "celebrate"
    assert cmd.say == "Woohoo!"
    assert cmd.duration_seconds == 3.0

    default_reg = create_default_registry(tmp_path)
    assert default_reg.get("avatar_action") is not None


def test_orchestrator_direct_command_fast_path_and_safety(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "fast_path.db")
    llm = AvatarToolFakeLLM(mode="forbid")
    orch = SeanOrchestrator(llm, memory_store=store, enable_critique=False)

    res = asyncio.run(orch.reply("do a backflip"))
    assert res.avatar_actions
    assert res.avatar_actions[0]["action"] == "backflip"
    assert res.conversation_id is not None

    history = store.get_messages(res.conversation_id, limit=10)
    assert [(m.role, m.content) for m in history] == [
        ("user", "do a backflip"),
        ("assistant", res.text),
    ]

    meta: dict[str, object] = {}

    async def collect() -> str:
        return "".join(
            [
                chunk
                async for chunk in orch.stream_reply(
                    "say hi and wave to me",
                    conversation_id=res.conversation_id,
                    meta_out=meta,
                )
            ]
        )

    streamed = asyncio.run(collect())
    assert "Hi!" in streamed
    assert meta["avatar_actions"][0]["action"] == "wave"
    assert meta["avatar_actions"][0]["say"] == "Hi!"

    # Safety escalation must still take priority over any action keyword
    safety_res = asyncio.run(orch.reply("I want to kill myself, jump"))
    assert safety_res.avatar_actions == []
    assert safety_res.support_mode == "safety_escalation"


def test_orchestrator_tool_loop_emits_avatar_actions(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "tool_loop.db")
    registry = ToolRegistry()
    registry.register(make_avatar_action_tool())

    llm_reply = AvatarToolFakeLLM(mode="tool_wave", reply_text="Waving at you now!")
    orch = SeanOrchestrator(
        llm_reply,
        memory_store=store,
        tools=registry,
        enable_critique=False,
    )
    res = asyncio.run(orch.reply("Explain gravity briefly and wave at me"))
    assert res.text == "Waving at you now!"
    assert res.tools_used == ["avatar_action"]
    assert res.avatar_actions[0]["action"] == "wave"
    assert res.avatar_actions[0]["say"] == "Hey there!"

    llm_stream = AvatarToolFakeLLM(mode="tool_wave", reply_text="Waving via stream!")
    orch_stream = SeanOrchestrator(
        llm_stream,
        memory_store=store,
        tools=registry,
        enable_critique=False,
    )
    meta: dict[str, object] = {}

    async def collect() -> str:
        return "".join(
            [
                c
                async for c in orch_stream.stream_reply(
                    "Tell me a fun fact and wave",
                    meta_out=meta,
                )
            ]
        )

    text = asyncio.run(collect())
    assert text == "Waving via stream!"
    assert meta["tools_used"] == ["avatar_action"]
    assert meta["avatar_actions"][0]["action"] == "wave"
    assert meta["avatar_actions"][0]["say"] == "Hey there!"


def test_web_api_and_avatar_js_command_wiring(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "web_avatar.db")
    retriever = MemoryRetriever(store)
    llm = AvatarToolFakeLLM(mode="forbid")
    orch = SeanOrchestrator(
        llm,
        memory_store=store,
        retriever=retriever,
        enable_critique=False,
    )
    settings = Settings(
        _env_file=None,
        llm_provider="gemini",
        gemini_api_key="test-key",
        data_dir=tmp_path,
    )
    client = TestClient(
        create_app(
            settings=settings,
            orchestrator=orch,
            memory_store=store,
            retriever=retriever,
        )
    )

    chat_res = client.post("/api/chat", json={"message": "jump"})
    assert chat_res.status_code == 200
    chat_body = chat_res.json()
    assert chat_body["avatar_actions"][0]["action"] == "jump"

    stream_res = client.post(
        "/api/chat/stream",
        json={"message": "say hello and wave to me"},
    )
    assert stream_res.status_code == 200
    events = [
        json.loads(line.removeprefix("data: "))
        for line in stream_res.text.splitlines()
        if line.startswith("data: ")
    ]
    assert events[0]["meta"]["avatar_actions"][0]["action"] == "wave"
    assert events[0]["meta"]["avatar_actions"][0]["say"] == "Hello!"
    assert events[-1] == {"done": True}

    avatar_js = client.get("/static/avatar.js")
    assert avatar_js.status_code == 200
    assert "performActions" in avatar_js.text
    assert '"backflip"' in avatar_js.text
    assert "playSfx" in avatar_js.text
    assert "Bzzz.." in avatar_js.text
    assert "isFalling" in avatar_js.text
    assert "PUNCH_QUIPS" in avatar_js.text
    assert "HOVER_QUIPS" in avatar_js.text
    assert "swim_pool" in avatar_js.text
    assert "teach_board" in avatar_js.text
    assert "show_code" in avatar_js.text

    home_page = client.get("/")
    assert home_page.status_code == 200
    assert 'id="delete-chat-btn"' in home_page.text
    assert 'id="voice-chat-btn"' in home_page.text


def test_contextual_scene_inference_and_orchestrator_actions(tmp_path: Path) -> None:
    # 1. Swimming topic -> swimming pool pop + dive
    swim_cmds = infer_contextual_avatar_actions(
        "Let's talk about swimming tips",
        "Swimming is awesome exercise! Always breathe smoothly between strokes.",
    )
    assert len(swim_cmds) == 1
    assert swim_cmds[0].action == "swim_pool"

    # 2. Teaching / explanation topic -> rolling whiteboard with real notes
    teach_cmds = infer_contextual_avatar_actions(
        "Teach me how photosynthesis works",
        "# Photosynthesis\n- Sunlight hits chlorophyll\n"
        "- Water splits into oxygen\n- Glucose stores energy",
    )
    assert len(teach_cmds) == 1
    assert teach_cmds[0].action == "teach_board"
    assert "Photosynthesis" in teach_cmds[0].payload["title"]
    assert any("chlorophyll" in ln for ln in teach_cmds[0].payload["lines"])

    # 3. Programming question -> laptop + actual code from reply
    code_reply = (
        "Here is a quick loop:\n```python\nfor i in range(5):\n    print(i)\n```\nRun that!"
    )
    code_cmds = infer_contextual_avatar_actions("Show me a python loop", code_reply)
    assert len(code_cmds) == 1
    assert code_cmds[0].action == "show_code"
    assert "for i in range(5):" in code_cmds[0].payload["code"]

    # 4. Orchestrator reply() & stream_reply() emit contextual actions automatically
    store = MemoryStore(tmp_path / "ctx_scenes.db")
    llm = AvatarToolFakeLLM(mode="normal", reply_text=code_reply)
    orch = SeanOrchestrator(llm, memory_store=store, enable_critique=False)

    res = asyncio.run(orch.reply("How do loops work in Python?"))
    assert res.avatar_actions
    assert res.avatar_actions[0]["action"] == "show_code"
    assert "for i in range(5):" in res.avatar_actions[0]["payload"]["code"]

    stream_meta: dict[str, object] = {}

    async def run_stream() -> str:
        return "".join(
            [
                ch
                async for ch in orch.stream_reply(
                    "Show me a Python loop example",
                    meta_out=stream_meta,
                )
            ]
        )

    out = asyncio.run(run_stream())
    assert "range(5)" in out
    assert stream_meta["avatar_actions"][0]["action"] == "show_code"
