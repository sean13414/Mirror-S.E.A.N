"""Data models for S.E.A.N.'s Phase 5 Multi-Step Task Navigator."""

from typing import Literal

from pydantic import BaseModel, Field

StepStatus = Literal["pending", "in_progress", "done", "failed", "skipped"]
PlanEventType = Literal["plan", "step_start", "step_done", "step_failed", "finish"]


class PlanStep(BaseModel):
    """One actionable step inside a multi-step execution plan."""

    step_id: int
    description: str = Field(min_length=1)
    suggested_tool: str | None = None
    status: StepStatus = "pending"
    note: str | None = None


class NavigatorEvent(BaseModel):
    """Live progress event emitted while a multi-step plan executes."""

    type: PlanEventType
    steps: list[PlanStep]
    current_step_id: int | None = None
    message: str = ""


class NavigatorOutcome(BaseModel):
    """Final structured result from running a multi-step plan."""

    steps: list[PlanStep]
    observations: list[str]
    tools_used: list[str]
    completed: bool
