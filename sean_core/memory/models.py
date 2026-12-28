"""Data models for S.E.A.N.'s persistent memory and structured user profile."""

from typing import Literal

from pydantic import BaseModel, Field

ProfileDomain = Literal[
    "vocabulary",
    "communication",
    "reasoning_expression",
    "emotional_expression",
    "humour",
    "learning",
    "project_context",
]

ConfidenceLevel = Literal[
    "explicitly_confirmed",
    "strongly_observed",
    "tentatively_inferred",
    "unknown",
]

TraitSource = Literal["user_provided", "inferred"]


class ConversationRecord(BaseModel):
    """Metadata and optional rolling summary for a persisted conversation thread."""

    id: str
    title: str
    summary: str = ""
    summarized_message_count: int = 0
    created_at: str
    updated_at: str


class StoredMessage(BaseModel):
    """A single persisted message belonging to a conversation."""

    id: int
    conversation_id: str
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1)
    created_at: str


class ProfileTrait(BaseModel):
    """One structured trait inside the 7-domain user model."""

    domain: ProfileDomain
    key: str = Field(min_length=1)
    value: str = Field(min_length=1)
    confidence: ConfidenceLevel = "tentatively_inferred"
    source: TraitSource = "inferred"
    updated_at: str


class MemoryItem(BaseModel):
    """A long-term fact, preference, or episodic note."""

    id: int
    content: str = Field(min_length=1)
    category: str = "general"
    source: TraitSource = "user_provided"
    confidence: ConfidenceLevel = "explicitly_confirmed"
    embedding: list[float] | None = None
    created_at: str


class ContextBoundary(BaseModel):
    """Explicit boundary marking projects/topics that are NOT the user's own work."""

    name: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    active: bool = True
    created_at: str


FeedbackRating = Literal["positive", "negative"]
RuleScope = Literal["communication", "reasoning", "teaching", "tools", "general"]
RuleStatus = Literal["candidate", "approved", "disabled"]


class FeedbackEvent(BaseModel):
    """A logged user feedback signal on a conversation turn."""

    id: int
    conversation_id: str | None = None
    user_prompt: str = Field(min_length=1)
    assistant_reply: str = Field(min_length=1)
    rating: FeedbackRating
    correction_note: str | None = None
    created_at: str


class BehavioralRule(BaseModel):
    """An auditable, confidence-scored rule distilled from user feedback."""

    id: int
    rule_text: str = Field(min_length=1)
    scope: RuleScope = "general"
    confidence: float = Field(default=0.75, ge=0.0, le=1.0)
    evidence_count: int = Field(default=1, ge=1)
    status: RuleStatus = "candidate"
    source_feedback_id: int | None = None
    created_at: str
    updated_at: str


ProjectStatus = Literal["active", "paused", "completed"]


class ProjectItem(BaseModel):
    """A persistent user project or long-running goal."""

    id: int
    title: str = Field(min_length=1)
    description: str = ""
    status: ProjectStatus = "active"
    progress_pct: int = Field(default=0, ge=0, le=100)
    created_at: str
    updated_at: str


class TaskItem(BaseModel):
    """An actionable task optionally linked to a persistent project."""

    id: int
    project_id: int | None = None
    title: str = Field(min_length=1)
    done: bool = False
    due_date: str | None = None
    created_at: str
    updated_at: str


class MusicProgressItem(BaseModel):
    """Performance-backed progress for a Music Helper lesson."""

    lesson_id: str
    instrument: str
    level: str
    title: str
    attempts_count: int = 0
    best_score: int = 0
    mastered: bool = False
    last_status: str = "not_started"
    improvement_areas: list[str] = Field(default_factory=list)
    last_practised_at: str


class MusicAttemptItem(BaseModel):
    """Logged record of one completed Guitar or Piano practice attempt."""

    id: int
    lesson_id: str
    instrument: str
    status: str
    score: int = 0
    confidence: float = 0.0
    issues: list[str] = Field(default_factory=list)
    feedback_summary: str = ""
    created_at: str


class MusicGoalItem(BaseModel):
    """User-selected practice goal in Music Helper."""

    id: int
    instrument: str
    goal_text: str = Field(min_length=1)
    target_date: str | None = None
    done: bool = False
    created_at: str
    updated_at: str

