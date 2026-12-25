"""Tests for Phase 4 Step 4.2 Web tools, SSRF security, and Orchestrator tool loop."""

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import httpx

from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryStore
from sean_core.orchestrator import SeanOrchestrator
from sean_core.tools import (
    ToolRegistry,
    looks_like_tool_prefix,
    make_calculator_tool,
    make_fetch_webpage_tool,
    make_web_search_tool,
    parse_tool_call,
)


class ToolLoopFakeLLM(LLMProvider):
    """Simulates chunked JSON tool invocation followed by a grounded final answer."""

    def __init__(self, *, trigger_tool: bool = True) -> None:
        self.trigger_tool = trigger_tool
        self.calls: list[list[ChatMessage]] = []

    @property
    def provider_name(self) -> str:
        return "fake-tool"

    @property
    def model_name(self) -> str:
        return "fake-tool-1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        self.calls.append(messages)
        if self.trigger_tool and len(self.calls) == 1:
            return LLMResponse(
                text='{"tool": "calculate", "args": {"expression": "sqrt(144) + 8"}}',
                model=self.model_name,
                provider=self.provider_name,
            )
        last = messages[-1].content
        if "[Tool Result: calculate (ok)]" in last:
            value = last.splitlines()[-1].strip()
            return LLMResponse(
                text=f"Computed answer is {value}.",
                model=self.model_name,
                provider=self.provider_name,
            )
        return LLMResponse(
            text="Direct prose answer.",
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
        self.calls.append(messages)
        if self.trigger_tool and len(self.calls) == 1:
            # Split JSON across multiple chunks to test prefix buffering
            yield '{"tool": '
            yield '"calculate", "args": '
            yield '{"expression": "sqrt(144) + 8"}}'
            return

        last = messages[-1].content
        if "[Tool Result: calculate (ok)]" in last:
            value = last.splitlines()[-1].strip()
            yield "Computed "
            yield f"answer is {value}."
            return

        yield "Direct "
        yield "prose answer."


def test_web_search_formats_results_and_handles_empty() -> None:
    def fake_search(query: str, max_results: int) -> list[dict[str, str]]:
        if query == "empty":
            return []
        return [
            {
                "title": "Python Docs",
                "href": "https://docs.python.org/3/",
                "body": "Official Python documentation.",
            }
        ]

    registry = ToolRegistry()
    registry.register(make_web_search_tool(search_fn=fake_search))

    res = asyncio.run(registry.execute("web_search", {"query": "python docs"}))
    assert res.ok is True
    assert "Python Docs" in res.output
    assert "https://docs.python.org/3/" in res.output

    empty_res = asyncio.run(registry.execute("web_search", {"query": "empty"}))
    assert empty_res.ok is True
    assert "No web search results" in empty_res.output


def test_fetch_webpage_extracts_text_and_blocks_ssrf() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        html = (
            "<html><head><script>alert(1)</script><style>body{}</style></head>"
            "<body><nav>Menu</nav><main><h1>Hello World</h1><p>Clean article text.</p></main>"
            "</body></html>"
        )
        return httpx.Response(200, text=html)

    registry = ToolRegistry()
    registry.register(
        make_fetch_webpage_tool(
            transport=httpx.MockTransport(handler),
            resolve_dns=False,
        )
    )

    ok = asyncio.run(registry.execute("fetch_webpage", {"url": "https://example.com/post"}))
    assert ok.ok is True
    assert "Hello World Clean article text." in ok.output
    assert "alert(1)" not in ok.output
    assert "Menu" not in ok.output

    # SSRF targets must be blocked
    for blocked_url in (
        "http://127.0.0.1:8000/api/health",
        "http://localhost/admin",
        "http://192.168.1.10/secret",
        "file:///C:/Windows/System32/drivers/etc/hosts",
    ):
        blocked = asyncio.run(registry.execute("fetch_webpage", {"url": blocked_url}))
        assert blocked.ok is False


def test_tool_runner_parser_and_prefix_detection() -> None:
    assert parse_tool_call("Just a normal answer.") is None
    assert parse_tool_call('```python\nprint("hi")\n```') is None

    parsed = parse_tool_call('```json\n{"tool": "calculate", "args": {"expression": "2+2"}}\n```')
    assert parsed is not None
    assert parsed.tool == "calculate"
    assert parsed.args == {"expression": "2+2"}

    assert looks_like_tool_prefix("Hello there") is False
    assert looks_like_tool_prefix("```python\nx=1") is False
    assert looks_like_tool_prefix("{") is None
    assert looks_like_tool_prefix('{"tool": "calculate"') is True


def test_orchestrator_reply_and_stream_execute_tools_cleanly(tmp_path: Path) -> None:
    registry = ToolRegistry()
    registry.register(make_calculator_tool())

    # 1. Non-streaming reply executes tool and feeds observation back
    store = MemoryStore(tmp_path / "tools_reply.db")
    llm_reply = ToolLoopFakeLLM(trigger_tool=True)
    orch = SeanOrchestrator(llm_reply, memory_store=store, tools=registry, enable_critique=False)

    res = asyncio.run(orch.reply("What is sqrt(144) + 8?"))
    assert res.text == "Computed answer is 20."
    assert res.tools_used == ["calculate"]
    assert len(llm_reply.calls) == 2

    # 2. Streaming reply buffers split tool JSON, runs tool, and streams clean final answer
    llm_stream = ToolLoopFakeLLM(trigger_tool=True)
    orch_stream = SeanOrchestrator(
        llm_stream,
        memory_store=store,
        tools=registry,
        enable_critique=False,
    )
    meta: dict[str, object] = {}

    async def collect_stream() -> str:
        return "".join(
            [
                chunk
                async for chunk in orch_stream.stream_reply(
                    "Compute sqrt(144) + 8",
                    meta_out=meta,
                )
            ]
        )

    streamed_text = asyncio.run(collect_stream())
    assert streamed_text == "Computed answer is 20."
    assert meta["tools_used"] == ["calculate"]
    assert "{" not in streamed_text

    # 3. Normal prose streams in 1 single LLM call
    llm_prose = ToolLoopFakeLLM(trigger_tool=False)
    orch_prose = SeanOrchestrator(llm_prose, tools=registry, enable_critique=False)

    async def collect_prose() -> str:
        return "".join([c async for c in orch_prose.stream_reply("Say hi")])

    assert asyncio.run(collect_prose()) == "Direct prose answer."
    assert len(llm_prose.calls) == 1
