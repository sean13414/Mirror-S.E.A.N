"""Persistent project & task tracker tool backed by `MemoryStore`."""

from typing import Literal

from pydantic import BaseModel, Field

from sean_core.memory import MemoryStore
from sean_core.tools.base import ToolDefinition, ToolExecutionError


class ProjectToolArgs(BaseModel):
    """Arguments accepted by `manage_projects`."""

    operation: Literal[
        "list_projects",
        "create_project",
        "add_task",
        "complete_task",
        "list_tasks",
    ]
    title: str = Field(default="", description="Project or task title when creating.")
    description: str = Field(default="", description="Optional short project description.")
    project_id: int | None = Field(default=None, description="Target project ID.")
    task_id: int | None = Field(default=None, description="Target task ID to complete.")


def make_project_tracker_tool(store: MemoryStore) -> ToolDefinition:
    """Create the `manage_projects` tool backed by SQLite `projects` and `tasks`."""

    def _run(args: ProjectToolArgs) -> str:
        op = args.operation
        if op == "list_projects":
            projects = store.list_projects()
            if not projects:
                return "No saved projects yet."
            return "\n".join(
                f"#{p.id} [{p.status}, {p.progress_pct}%] {p.title}"
                + (f" — {p.description}" if p.description else "")
                for p in projects
            )
        if op == "create_project":
            if not args.title.strip():
                raise ToolExecutionError("Project title is required.")
            p = store.create_project(args.title, description=args.description)
            return f"Created project #{p.id}: {p.title}"
        if op == "add_task":
            if not args.title.strip():
                raise ToolExecutionError("Task title is required.")
            t = store.create_task(args.title, project_id=args.project_id)
            return f"Added task #{t.id}: {t.title}"
        if op == "complete_task":
            if args.task_id is None:
                raise ToolExecutionError("task_id is required to complete a task.")
            updated = store.update_task(args.task_id, done=True)
            if updated is None:
                raise ToolExecutionError(f"Task #{args.task_id} not found.")
            return f"Marked task #{updated.id} ('{updated.title}') as done."
        if op == "list_tasks":
            tasks = store.list_tasks(project_id=args.project_id)
            if not tasks:
                return "No tasks recorded yet."
            return "\n".join(
                f"#{t.id} [{'x' if t.done else ' '}] {t.title}"
                + (f" (project #{t.project_id})" if t.project_id else "")
                for t in tasks
            )
        raise ToolExecutionError(f"Unsupported project operation: {op}")

    return ToolDefinition(
        name="manage_projects",
        description="List, create, and update persistent user projects and tasks in SQLite.",
        args_schema=ProjectToolArgs,
        handler=_run,
        permission="safe_compute",
    )
