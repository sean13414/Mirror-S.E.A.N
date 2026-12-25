"""Stateless avatar action tool allowing S.E.A.N. to animate on natural-language requests."""

from pydantic import BaseModel, Field

from sean_core.avatar import AvatarActionName, AvatarCommand
from sean_core.tools.base import ToolDefinition, ToolResult


class AvatarActionArgs(BaseModel):
    """Arguments for triggering an action on S.E.A.N.'s 3D avatar."""

    action: AvatarActionName
    say: str | None = Field(default=None, max_length=160)
    duration_seconds: float = Field(default=2.6, ge=0.5, le=15.0)


def make_avatar_action_tool() -> ToolDefinition:
    """Create the `avatar_action` tool that emits an AvatarCommand via ToolResult metadata."""

    def _run_avatar_action(args: AvatarActionArgs) -> ToolResult:
        cmd = AvatarCommand(
            action=args.action,
            say=args.say.strip() if args.say and args.say.strip() else None,
            duration_seconds=args.duration_seconds,
        )
        msg = f"Queued avatar action '{cmd.action}'"
        if cmd.say:
            msg += f" saying '{cmd.say}'"
        return ToolResult(
            tool_name="avatar_action",
            ok=True,
            output=msg + ".",
            metadata={"avatar_command": cmd.model_dump()},
        )

    return ToolDefinition(
        name="avatar_action",
        description=(
            "Make S.E.A.N.'s 3D character perform an action on screen "
            "(jump, wave, dance, spin, backflip, sit, stand, walk, stretch, "
            "bow, celebrate, work_laptop, read_book, sleep) with optional `say` phrase."
        ),
        args_schema=AvatarActionArgs,
        handler=_run_avatar_action,
        permission="safe_compute",
    )
