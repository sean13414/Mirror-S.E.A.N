"""Tool registry, safe built-in tools, and provider-agnostic runner for S.E.A.N."""

from pathlib import Path
from typing import TYPE_CHECKING

from sean_core.tools.avatar import AvatarActionArgs, make_avatar_action_tool
from sean_core.tools.base import (
    ToolDefinition,
    ToolExecutionError,
    ToolPermission,
    ToolRegistry,
    ToolResult,
)
from sean_core.tools.builtin import (
    CalculateArgs,
    ReadFileArgs,
    make_calculator_tool,
    make_workspace_reader_tool,
    run_calculator,
)
from sean_core.tools.projects import ProjectToolArgs, make_project_tracker_tool
from sean_core.tools.runner import (
    ToolCallRequest,
    build_tool_prompt,
    looks_like_tool_prefix,
    parse_tool_call,
)
from sean_core.tools.sandbox import (
    PythonSandboxArgs,
    make_python_sandbox_tool,
    run_python_sandbox,
    validate_safe_python,
)
from sean_core.tools.web import (
    FetchWebpageArgs,
    WebSearchArgs,
    make_fetch_webpage_tool,
    make_web_search_tool,
)

if TYPE_CHECKING:
    from sean_core.memory import MemoryStore


def create_default_registry(
    workspace_root: Path,
    *,
    memory_store: "MemoryStore | None" = None,
) -> ToolRegistry:
    """Register S.E.A.N.'s safe built-in, learning, and workspace tools."""
    registry = ToolRegistry()
    registry.register(make_calculator_tool())
    registry.register(make_workspace_reader_tool(workspace_root))
    registry.register(make_web_search_tool())
    registry.register(make_fetch_webpage_tool())
    registry.register(make_avatar_action_tool())
    registry.register(make_python_sandbox_tool())
    if memory_store is not None:
        registry.register(make_project_tracker_tool(memory_store))
    return registry


__all__ = [
    "AvatarActionArgs",
    "CalculateArgs",
    "FetchWebpageArgs",
    "ProjectToolArgs",
    "PythonSandboxArgs",
    "ReadFileArgs",
    "ToolCallRequest",
    "ToolDefinition",
    "ToolExecutionError",
    "ToolPermission",
    "ToolRegistry",
    "ToolResult",
    "WebSearchArgs",
    "build_tool_prompt",
    "create_default_registry",
    "looks_like_tool_prefix",
    "make_avatar_action_tool",
    "make_calculator_tool",
    "make_fetch_webpage_tool",
    "make_project_tracker_tool",
    "make_python_sandbox_tool",
    "make_web_search_tool",
    "make_workspace_reader_tool",
    "parse_tool_call",
    "run_calculator",
    "run_python_sandbox",
    "validate_safe_python",
]
