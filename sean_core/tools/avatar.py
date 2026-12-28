"""Stateless avatar action tool allowing S.E.A.N. to animate on natural-language requests."""

from typing import get_args

from pydantic import BaseModel, Field

from sean_core.avatar import AvatarActionName, AvatarCommand
from sean_core.avatar.commands import build_custom_motion_payload
from sean_core.tools.base import ToolDefinition, ToolResult

_KNOWN_ACTIONS = set(get_args(AvatarActionName))


class AvatarActionArgs(BaseModel):
    """Arguments for triggering an action on S.E.A.N.'s 3D avatar."""

    action: str = Field(
        description=(
            "Named action (jump, wave, dance, spin, backflip, roll, pushup, cartwheel, "
            "moonwalk, kick, clap, salute, kneel, dab, lie_down, crouch, guitar_play, "
            "piano_play, sit, stand, walk, stretch, bow, celebrate, work_laptop, read_book, "
            "sleep, swim_pool) or any physical action phrase for procedural animation."
        )
    )
    say: str | None = Field(default=None, max_length=160)
    duration_seconds: float = Field(default=2.8, ge=0.5, le=15.0)
    motion_posture: str | None = Field(default=None, max_length=32)


def make_avatar_action_tool() -> ToolDefinition:
    """Create the `avatar_action` tool that emits an AvatarCommand via ToolResult metadata."""

    def _run_avatar_action(args: AvatarActionArgs) -> ToolResult:
        raw_action = args.action.strip()
        normalized = raw_action.lower().replace(" ", "_").replace("-", "_")
        payload: dict[str, object] = {}
        action_name: AvatarActionName
        if normalized in _KNOWN_ACTIONS and normalized != "custom":
            action_name = normalized  # type: ignore[assignment]
        else:
            action_name = "custom"
            payload = build_custom_motion_payload(raw_action)
            if args.motion_posture:
                motion = dict(payload.get("motion", {}))
                motion["posture"] = args.motion_posture.strip().lower()
                payload["motion"] = motion

        cmd = AvatarCommand(
            action=action_name,
            say=args.say.strip() if args.say and args.say.strip() else None,
            duration_seconds=args.duration_seconds,
            payload=payload,
        )
        msg = f"Queued avatar action '{cmd.action}'"
        if payload.get("label"):
            msg += f" ({payload['label']})"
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
            "Make S.E.A.N.'s 3D character perform ANY physical action on screen "
            "(jump, wave, dance, spin, backflip, roll, pushup, cartwheel, moonwalk, kick, "
            "clap, salute, kneel, dab, lie_down, crouch, guitar_play, piano_play, sit, "
            "stand, walk, stretch, bow, celebrate, work_laptop, read_book, sleep, swim_pool, "
            "or any custom physical movement phrase) with optional `say` line."
        ),
        args_schema=AvatarActionArgs,
        handler=_run_avatar_action,
        permission="safe_compute",
    )
