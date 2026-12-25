"""Provider-agnostic JSON tool-call protocol and stream-prefix detection."""

import json
import re
from typing import Any

from pydantic import BaseModel, ValidationError

from sean_core.tools.base import ToolRegistry


class ToolCallRequest(BaseModel):
    """Structured tool invocation emitted by an LLM."""

    tool: str
    args: dict[str, Any] = {}


def build_tool_prompt(registry: ToolRegistry) -> str:
    """Describe available tools and the lightweight JSON invocation format."""
    return (
        "Available tools:\n"
        f"{registry.describe_for_prompt()}\n\n"
        "Tool use rules:\n"
        "- Only call a tool when exact math, reading a file, or live web info is needed.\n"
        "- To call a tool, respond with ONLY a JSON object and nothing else:\n"
        '  {"tool": "<tool_name>", "args": {<arguments>}}\n'
        "- If you can answer accurately without a tool, reply normally in plain text."
    )


def parse_tool_call(raw_text: str) -> ToolCallRequest | None:
    """Parse a JSON tool invocation if present; return None for normal prose."""
    stripped = raw_text.strip()
    if not stripped:
        return None

    fenced = re.match(r"^```(?:json)?\s*(\{.*\})\s*```$", stripped, re.DOTALL)
    candidate = fenced.group(1) if fenced else stripped

    if not candidate.startswith("{") or not candidate.endswith("}"):
        return None

    try:
        data = json.loads(candidate)
    except json.JSONDecodeError:
        return None

    if not isinstance(data, dict) or "tool" not in data:
        return None

    try:
        return ToolCallRequest.model_validate(data)
    except ValidationError:
        return None


def looks_like_tool_prefix(buffer: str) -> bool | None:
    """Determine if a streaming buffer could be a tool-call JSON block.

    Returns:
        True: Clearly starts like a JSON tool object or fenced JSON block.
        False: Clearly normal prose or non-JSON code block (flush immediately).
        None: Too short to tell yet; wait for a few more characters.
    """
    stripped = buffer.lstrip()
    if not stripped:
        return None

    if stripped.startswith("{"):
        if len(stripped) < 10:
            return None
        return '"tool"' in stripped or stripped.startswith('{"tool')

    if stripped.startswith("`"):
        if len(stripped) < 8:
            return None
        return (
            stripped.startswith("```json")
            or stripped.startswith("```\n{")
            or stripped.startswith("```{")
        )

    return False
