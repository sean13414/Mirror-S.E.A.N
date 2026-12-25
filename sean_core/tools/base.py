"""Tool registry, schema validation, and permission enforcement for S.E.A.N."""

import inspect
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

ToolPermission = Literal["read_only", "safe_compute", "confirm_required"]


class ToolExecutionError(RuntimeError):
    """Raised by a tool when an operation fails cleanly (e.g., blocked path)."""


class ToolResult(BaseModel):
    """Normalized outcome returned to the orchestrator/planner after running a tool."""

    tool_name: str
    ok: bool
    output: str = ""
    error: str | None = None
    metadata: dict[str, Any] | None = None


@dataclass(frozen=True)
class ToolDefinition:
    """Declarative specification for one registered tool."""

    name: str
    description: str
    args_schema: type[BaseModel]
    handler: Callable[[Any], str | ToolResult | Awaitable[str | ToolResult]]
    permission: ToolPermission = "read_only"


class ToolRegistry:
    """Central catalog of validated tools with permission checks."""

    def __init__(self) -> None:
        self._tools: dict[str, ToolDefinition] = {}

    def register(self, tool: ToolDefinition) -> None:
        """Register a tool, rejecting duplicate names."""
        if not tool.name.strip():
            raise ValueError("Tool name cannot be empty.")
        if tool.name in self._tools:
            raise ValueError(f"Tool '{tool.name}' is already registered.")
        self._tools[tool.name] = tool

    def get(self, name: str) -> ToolDefinition | None:
        return self._tools.get(name)

    def list_tools(self) -> list[ToolDefinition]:
        return list(self._tools.values())

    def describe_for_prompt(self) -> str:
        """Render a concise tool catalog with JSON schemas for LLM tool selection."""
        if not self._tools:
            return "No tools are currently registered."
        lines: list[str] = []
        for tool in self._tools.values():
            schema = tool.args_schema.model_json_schema()
            props = schema.get("properties", {})
            required = set(schema.get("required", []))
            param_desc = ", ".join(
                f"{k}{'*' if k in required else ''}: {v.get('type', 'any')}"
                for k, v in props.items()
            )
            lines.append(
                f"- {tool.name}({param_desc}) [{tool.permission}]: {tool.description}"
            )
        return "\n".join(lines)

    async def execute(
        self,
        tool_name: str,
        raw_args: dict[str, Any] | str,
        *,
        allow_confirm_required: bool = False,
    ) -> ToolResult:
        """Validate arguments, check permission tier, and run the tool safely."""
        tool = self._tools.get(tool_name)
        if tool is None:
            return ToolResult(
                tool_name=tool_name,
                ok=False,
                error=f"Unknown tool '{tool_name}'.",
            )

        if tool.permission == "confirm_required" and not allow_confirm_required:
            return ToolResult(
                tool_name=tool_name,
                ok=False,
                error=(
                    f"Tool '{tool_name}' requires explicit user confirmation before running."
                ),
            )

        parsed_args: dict[str, Any]
        if isinstance(raw_args, str):
            try:
                loaded = json.loads(raw_args)
            except json.JSONDecodeError as exc:
                return ToolResult(
                    tool_name=tool_name,
                    ok=False,
                    error=f"Invalid JSON arguments: {exc}",
                )
            if not isinstance(loaded, dict):
                return ToolResult(
                    tool_name=tool_name,
                    ok=False,
                    error="Tool arguments JSON must decode to an object.",
                )
            parsed_args = loaded
        else:
            parsed_args = raw_args

        try:
            validated = tool.args_schema.model_validate(parsed_args)
        except ValidationError as exc:
            return ToolResult(
                tool_name=tool_name,
                ok=False,
                error=f"Argument validation failed: {exc.errors()[0]['msg']}",
            )

        try:
            result = tool.handler(validated)
            if inspect.isawaitable(result):
                output = await result
            else:
                output = result
        except (ToolExecutionError, ValueError) as exc:
            return ToolResult(tool_name=tool_name, ok=False, error=str(exc))

        if isinstance(output, ToolResult):
            return output
        return ToolResult(tool_name=tool_name, ok=True, output=output)
