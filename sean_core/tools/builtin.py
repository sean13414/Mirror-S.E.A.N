"""Safe built-in starter tools: AST math evaluator and sandboxed workspace reader."""

import ast
import math
import operator
from collections.abc import Callable
from pathlib import Path

from pydantic import BaseModel, Field

from sean_core.tools.base import ToolDefinition, ToolExecutionError

_BINARY_OPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS: dict[type[ast.unaryop], Callable[[float], float]] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_SAFE_FUNCTIONS: dict[str, Callable[..., float]] = {
    "abs": abs,
    "round": round,
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log,
    "log10": math.log10,
}

_SAFE_CONSTANTS: dict[str, float] = {
    "pi": math.pi,
    "e": math.e,
}

_BLOCKED_FILENAMES = {".env", ".env.local", ".env.production"}
_BLOCKED_PARTS = {".venv", ".git", "__pycache__"}
_BLOCKED_SUFFIXES = {".db", ".sqlite", ".sqlite3"}


class CalculateArgs(BaseModel):
    """Arguments for the safe AST math calculator."""

    expression: str = Field(min_length=1, max_length=200)


class ReadFileArgs(BaseModel):
    """Arguments for reading a text file inside the allowed workspace."""

    relative_path: str = Field(min_length=1, max_length=260)
    start_line: int = Field(default=1, ge=1)
    max_lines: int = Field(default=80, ge=1, le=200)


def _eval_ast_node(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_ast_node(node.body)

    if isinstance(node, ast.Constant) and isinstance(node.value, int | float):
        if isinstance(node.value, bool):
            raise ToolExecutionError("Booleans are not valid numbers in math expressions.")
        return float(node.value)

    if isinstance(node, ast.Name):
        if node.id in _SAFE_CONSTANTS:
            return _SAFE_CONSTANTS[node.id]
        raise ToolExecutionError(f"Unknown symbol '{node.id}' in expression.")

    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval_ast_node(node.operand))

    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
        left = _eval_ast_node(node.left)
        right = _eval_ast_node(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ToolExecutionError("Exponent exceeds safe limit (|exponent| <= 1000).")
        try:
            return _BINARY_OPS[type(node.op)](left, right)
        except ZeroDivisionError as exc:
            raise ToolExecutionError("Division by zero is undefined.") from exc
        except OverflowError as exc:
            raise ToolExecutionError("Result is too large to compute safely.") from exc

    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        if node.keywords:
            raise ToolExecutionError("Keyword arguments are not supported in math calls.")
        func = _SAFE_FUNCTIONS.get(node.func.id)
        if func is None:
            raise ToolExecutionError(f"Function '{node.func.id}' is not allowed.")
        args = [_eval_ast_node(arg) for arg in node.args]
        try:
            return float(func(*args))
        except (TypeError, ValueError) as exc:
            raise ToolExecutionError(f"Math function error: {exc}") from exc

    raise ToolExecutionError(f"Unsupported syntax in math expression: {type(node).__name__}")


def run_calculator(args: CalculateArgs) -> str:
    """Safely evaluate a math expression using an AST whitelist (never `eval`)."""
    try:
        tree = ast.parse(args.expression.strip(), mode="eval")
    except SyntaxError as exc:
        raise ToolExecutionError(f"Invalid math syntax: {exc.msg}") from exc

    result = _eval_ast_node(tree)
    if result.is_integer():
        return str(int(result))
    return f"{result:.10g}"


def make_calculator_tool() -> ToolDefinition:
    """Create the `calculate` tool definition."""
    return ToolDefinition(
        name="calculate",
        description="Safely evaluate arithmetic and math expressions (supports sqrt, pi, etc.).",
        args_schema=CalculateArgs,
        handler=run_calculator,
        permission="safe_compute",
    )


def make_workspace_reader_tool(workspace_root: Path) -> ToolDefinition:
    """Create a sandboxed `read_workspace_file` tool locked inside `workspace_root`."""
    resolved_root = workspace_root.resolve()

    def _read_file(args: ReadFileArgs) -> str:
        candidate = (resolved_root / args.relative_path).resolve()
        if not candidate.is_relative_to(resolved_root):
            raise ToolExecutionError(
                "Access denied: path escapes the allowed workspace directory."
            )

        rel_parts = set(candidate.relative_to(resolved_root).parts)
        if candidate.name.lower() in _BLOCKED_FILENAMES or (rel_parts & _BLOCKED_PARTS):
            raise ToolExecutionError(
                f"Access denied: '{args.relative_path}' is a protected environment/system file."
            )
        if candidate.suffix.lower() in _BLOCKED_SUFFIXES:
            raise ToolExecutionError(
                f"Access denied: '{args.relative_path}' is a protected database file."
            )

        if not candidate.exists() or not candidate.is_file():
            raise ToolExecutionError(f"File not found: '{args.relative_path}'.")

        try:
            lines = candidate.read_text(encoding="utf-8").splitlines()
        except UnicodeDecodeError as exc:
            raise ToolExecutionError(
                f"Cannot read '{args.relative_path}': file is not valid UTF-8 text."
            ) from exc

        start_idx = args.start_line - 1
        end_idx = start_idx + args.max_lines
        selected = lines[start_idx:end_idx]
        if not selected:
            return f"File '{args.relative_path}' has {len(lines)} lines; requested range is empty."

        numbered = [
            f"{line_no}: {text}"
            for line_no, text in enumerate(selected, start=args.start_line)
        ]
        return "\n".join(numbered)

    return ToolDefinition(
        name="read_workspace_file",
        description=(
            "Read a UTF-8 text file inside the S.E.A.N. workspace (blocks secrets & escapes)."
        ),
        args_schema=ReadFileArgs,
        handler=_read_file,
        permission="read_only",
    )
