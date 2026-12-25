"""Unit and security tests for Phase 4 Step 4.1 ToolRegistry and built-in tools."""

import asyncio
from pathlib import Path

import pytest
from pydantic import BaseModel

from sean_core.memory import MemoryStore
from sean_core.tools import (
    ToolDefinition,
    ToolRegistry,
    make_calculator_tool,
    make_project_tracker_tool,
    make_python_sandbox_tool,
    make_workspace_reader_tool,
)


class _PingArgs(BaseModel):
    target: str


def test_registry_registration_validation_and_permission_gate() -> None:
    registry = ToolRegistry()

    async def _async_ping(args: _PingArgs) -> str:
        return f"pong:{args.target}"

    tool = ToolDefinition(
        name="ping",
        description="Ping a target",
        args_schema=_PingArgs,
        handler=_async_ping,
        permission="confirm_required",
    )
    registry.register(tool)

    with pytest.raises(ValueError, match="already registered"):
        registry.register(tool)

    # Blocked without explicit confirmation
    blocked = asyncio.run(registry.execute("ping", {"target": "local"}))
    assert blocked.ok is False
    assert "confirmation" in (blocked.error or "")

    # Allowed when confirmed
    allowed = asyncio.run(
        registry.execute("ping", '{"target": "local"}', allow_confirm_required=True)
    )
    assert allowed.ok is True
    assert allowed.output == "pong:local"

    # Unknown tool & schema validation failure return clean ToolResult errors
    unknown = asyncio.run(registry.execute("missing_tool", {}))
    assert unknown.ok is False
    bad_args = asyncio.run(registry.execute("ping", {}, allow_confirm_required=True))
    assert bad_args.ok is False


def test_calculator_evaluates_math_and_blocks_code_injection() -> None:
    registry = ToolRegistry()
    registry.register(make_calculator_tool())

    res = asyncio.run(registry.execute("calculate", {"expression": "sqrt(144) + 2 ** 3"}))
    assert res.ok is True
    assert res.output == "20"

    div_zero = asyncio.run(registry.execute("calculate", {"expression": "10 / 0"}))
    assert div_zero.ok is False
    assert "zero" in (div_zero.error or "").lower()

    big_pow = asyncio.run(registry.execute("calculate", {"expression": "9 ** 9999"}))
    assert big_pow.ok is False

    # Code injection attempts must be rejected by AST whitelist
    injection = asyncio.run(
        registry.execute("calculate", {"expression": "__import__('os').system('echo pwned')"})
    )
    assert injection.ok is False


def test_workspace_reader_allows_safe_files_and_blocks_escapes_and_secrets(
    tmp_path: Path,
) -> None:
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    (workspace / "notes.txt").write_text("line one\nline two\nline three\n", encoding="utf-8")
    (workspace / ".env").write_text("SEAN_GEMINI_API_KEY=secret", encoding="utf-8")
    (workspace / "sean.db").write_text("binary-db", encoding="utf-8")

    outside = tmp_path / "outside_secret.txt"
    outside.write_text("do not leak", encoding="utf-8")

    registry = ToolRegistry()
    registry.register(make_workspace_reader_tool(workspace))

    ok = asyncio.run(
        registry.execute(
            "read_workspace_file",
            {"relative_path": "notes.txt", "start_line": 2, "max_lines": 2},
        )
    )
    assert ok.ok is True
    assert "2: line two" in ok.output
    assert "3: line three" in ok.output

    # Block ../ traversal outside workspace
    traversal = asyncio.run(
        registry.execute("read_workspace_file", {"relative_path": "../outside_secret.txt"})
    )
    assert traversal.ok is False
    assert "escapes" in (traversal.error or "")

    # Block .env and .db files inside workspace
    env_read = asyncio.run(
        registry.execute("read_workspace_file", {"relative_path": ".env"})
    )
    assert env_read.ok is False
    db_read = asyncio.run(
        registry.execute("read_workspace_file", {"relative_path": "sean.db"})
    )
    assert db_read.ok is False


def test_python_sandbox_executes_safe_code_and_blocks_dangerous_ops() -> None:
    registry = ToolRegistry()
    registry.register(make_python_sandbox_tool())

    ok = asyncio.run(
        registry.execute(
            "python_sandbox",
            {"code": "nums = [x * x for x in range(1, 5)]\nprint('squares:', sum(nums))"},
        )
    )
    assert ok.ok is True
    assert "squares: 30" in ok.output

    blocked_import = asyncio.run(
        registry.execute("python_sandbox", {"code": "import os\nprint(os.getcwd())"})
    )
    assert blocked_import.ok is False
    assert "blocked" in (blocked_import.error or "").lower()

    blocked_open = asyncio.run(
        registry.execute("python_sandbox", {"code": "open('secret.txt', 'w')"})
    )
    assert blocked_open.ok is False

    blocked_dunder = asyncio.run(
        registry.execute("python_sandbox", {"code": "print((1).__class__)"})
    )
    assert blocked_dunder.ok is False

    bad_syntax = asyncio.run(
        registry.execute("python_sandbox", {"code": "def oops(: pass"})
    )
    assert bad_syntax.ok is False
    assert "syntax" in (bad_syntax.error or "").lower()


def test_project_tracker_tool_crud(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "tools_proj.db")
    registry = ToolRegistry()
    registry.register(make_project_tracker_tool(store))

    created = asyncio.run(
        registry.execute(
            "manage_projects",
            {
                "operation": "create_project",
                "title": "Science Fair Sensor",
                "description": "Measure solar panel voltage",
            },
        )
    )
    assert created.ok is True
    assert "Created project #1" in created.output

    added_task = asyncio.run(
        registry.execute(
            "manage_projects",
            {"operation": "add_task", "title": "Wire ADC", "project_id": 1},
        )
    )
    assert added_task.ok is True

    completed = asyncio.run(
        registry.execute(
            "manage_projects",
            {"operation": "complete_task", "task_id": 1},
        )
    )
    assert completed.ok is True

    listed = asyncio.run(
        registry.execute("manage_projects", {"operation": "list_projects"})
    )
    assert listed.ok is True
    assert "100%" in listed.output

