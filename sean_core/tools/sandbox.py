"""Safe, isolated Python practice sandbox for experimenting and teaching code."""

import ast
import subprocess
import sys
import tempfile
from pathlib import Path

from pydantic import BaseModel, Field

from sean_core.tools.base import ToolDefinition, ToolExecutionError

_BLOCKED_MODULES: frozenset[str] = frozenset({
    "builtins",
    "ctypes",
    "http",
    "importlib",
    "io",
    "multiprocessing",
    "os",
    "pathlib",
    "pickle",
    "pty",
    "shutil",
    "signal",
    "socket",
    "sqlite3",
    "subprocess",
    "sys",
    "tempfile",
    "threading",
    "urllib",
    "webbrowser",
})

_BLOCKED_BUILTINS: frozenset[str] = frozenset({
    "__import__",
    "breakpoint",
    "compile",
    "delattr",
    "eval",
    "exec",
    "getattr",
    "globals",
    "input",
    "locals",
    "open",
    "setattr",
    "vars",
})

_MAX_OUTPUT_CHARS = 3500


class PythonSandboxArgs(BaseModel):
    """Arguments accepted by `python_sandbox`."""

    code: str = Field(
        min_length=1,
        max_length=2500,
        description="Short self-contained Python snippet to execute safely and capture stdout.",
    )


def validate_safe_python(code: str) -> None:
    """Inspect Python AST and reject file/network/process escapes before execution."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise ToolExecutionError(f"Python syntax error on line {exc.lineno}: {exc.msg}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod in _BLOCKED_MODULES:
                    raise ToolExecutionError(
                        f"Import '{alias.name}' is blocked inside the learning sandbox."
                    )
        elif isinstance(node, ast.ImportFrom):
            root_mod = (node.module or "").split(".")[0]
            if root_mod in _BLOCKED_MODULES:
                raise ToolExecutionError(
                    f"Import from '{node.module}' is blocked inside the learning sandbox."
                )
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise ToolExecutionError(
                f"Dunder attribute access ('{node.attr}') is blocked inside the learning sandbox."
            )
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in _BLOCKED_BUILTINS:
                raise ToolExecutionError(
                    f"Builtin '{node.func.id}()' is blocked inside the learning sandbox."
                )


def run_python_sandbox(code: str, *, timeout_seconds: float = 4.0) -> str:
    """Validate and run a small Python snippet inside an isolated subprocess."""
    validate_safe_python(code)
    with tempfile.TemporaryDirectory() as tmpdir:
        script_path = Path(tmpdir) / "snippet.py"
        script_path.write_text(code, encoding="utf-8")
        try:
            proc = subprocess.run(
                [sys.executable, "-I", "-S", str(script_path)],
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
            )
        except subprocess.TimeoutExpired as exc:
            raise ToolExecutionError(
                f"Snippet timed out after {timeout_seconds:.1f}s (check for infinite loops)."
            ) from exc

    stdout = (proc.stdout or "").strip()
    stderr = (proc.stderr or "").strip()
    parts: list[str] = []
    if stdout:
        parts.append(stdout[:_MAX_OUTPUT_CHARS])
    if stderr:
        parts.append(f"[stderr]\n{stderr[:1200]}")
    if proc.returncode != 0 and not stderr:
        parts.append(f"[exited with code {proc.returncode}]")
    return "\n".join(parts) if parts else "(ran cleanly with no printed output)"


def make_python_sandbox_tool() -> ToolDefinition:
    """Construct the registered `python_sandbox` learning tool."""

    def _run(args: PythonSandboxArgs) -> str:
        return run_python_sandbox(args.code)

    return ToolDefinition(
        name="python_sandbox",
        description=(
            "Run a short safe Python learning snippet in an isolated sandbox and return output."
        ),
        args_schema=PythonSandboxArgs,
        handler=_run,
        permission="safe_compute",
    )
