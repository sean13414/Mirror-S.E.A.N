"""SQLite persistence repository for S.E.A.N.'s memory and structured profile.

Uses Python's built-in `sqlite3` module so there is zero database server
overhead and minimal RAM usage.
"""

import json
import re
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from sean_core.memory.models import (
    BehavioralRule,
    ConfidenceLevel,
    ContextBoundary,
    ConversationRecord,
    FeedbackEvent,
    FeedbackRating,
    MemoryItem,
    MusicAttemptItem,
    MusicGoalItem,
    MusicProgressItem,
    ProfileDomain,
    ProfileTrait,
    ProjectItem,
    ProjectStatus,
    RuleScope,
    RuleStatus,
    StoredMessage,
    TaskItem,
    TraitSource,
)


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


class MemoryStore:
    """Manages conversations, 7-domain user traits, memories, and context boundaries."""

    def __init__(self, db_path: Path | str) -> None:
        self._db_path = str(db_path)
        if self._db_path != ":memory:":
            Path(self._db_path).parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        if self._db_path != ":memory:":
            conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            fts_exists = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'memories_fts'"
            ).fetchone()
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    summary TEXT NOT NULL DEFAULT '',
                    summarized_message_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id TEXT NOT NULL
                        REFERENCES conversations(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_messages_conversation
                    ON messages(conversation_id, id);

                CREATE TABLE IF NOT EXISTS profile_traits (
                    domain TEXT NOT NULL,
                    trait_key TEXT NOT NULL,
                    value TEXT NOT NULL,
                    confidence TEXT NOT NULL,
                    source TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (domain, trait_key)
                );

                CREATE TABLE IF NOT EXISTS memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    content TEXT NOT NULL,
                    category TEXT NOT NULL,
                    source TEXT NOT NULL,
                    confidence TEXT NOT NULL,
                    embedding_json TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
                    content,
                    category,
                    content='memories',
                    content_rowid='id'
                );

                CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
                    INSERT INTO memories_fts(rowid, content, category)
                    VALUES (new.id, new.content, new.category);
                END;

                CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
                    INSERT INTO memories_fts(memories_fts, rowid, content, category)
                    VALUES ('delete', old.id, old.content, old.category);
                END;

                CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
                    INSERT INTO memories_fts(memories_fts, rowid, content, category)
                    VALUES ('delete', old.id, old.content, old.category);
                    INSERT INTO memories_fts(rowid, content, category)
                    VALUES (new.id, new.content, new.category);
                END;

                CREATE TABLE IF NOT EXISTS context_boundaries (
                    name TEXT PRIMARY KEY,
                    reason TEXT NOT NULL,
                    active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS feedback_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id TEXT,
                    user_prompt TEXT NOT NULL,
                    assistant_reply TEXT NOT NULL,
                    rating TEXT NOT NULL,
                    correction_note TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS behavioral_rules (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    rule_text TEXT NOT NULL,
                    scope TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    evidence_count INTEGER NOT NULL DEFAULT 1,
                    status TEXT NOT NULL,
                    source_feedback_id INTEGER,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS projects (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'active',
                    progress_pct INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    done INTEGER NOT NULL DEFAULT 0,
                    due_date TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS music_progress (
                    lesson_id TEXT PRIMARY KEY,
                    instrument TEXT NOT NULL,
                    level TEXT NOT NULL,
                    title TEXT NOT NULL,
                    attempts_count INTEGER NOT NULL DEFAULT 0,
                    best_score INTEGER NOT NULL DEFAULT 0,
                    mastered INTEGER NOT NULL DEFAULT 0,
                    last_status TEXT NOT NULL DEFAULT 'not_started',
                    improvement_areas_json TEXT NOT NULL DEFAULT '[]',
                    last_practised_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS music_attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    lesson_id TEXT NOT NULL,
                    instrument TEXT NOT NULL,
                    status TEXT NOT NULL,
                    score INTEGER NOT NULL DEFAULT 0,
                    confidence REAL NOT NULL DEFAULT 0.0,
                    issues_json TEXT NOT NULL DEFAULT '[]',
                    feedback_summary TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS music_goals (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    instrument TEXT NOT NULL,
                    goal_text TEXT NOT NULL,
                    target_date TEXT,
                    done INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            conv_cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(conversations)").fetchall()
            }
            if "summary" not in conv_cols:
                conn.execute(
                    "ALTER TABLE conversations ADD COLUMN summary TEXT NOT NULL DEFAULT ''"
                )
            if "summarized_message_count" not in conv_cols:
                conn.execute(
                    "ALTER TABLE conversations "
                    "ADD COLUMN summarized_message_count INTEGER NOT NULL DEFAULT 0"
                )
            if fts_exists is None:
                conn.execute("INSERT INTO memories_fts(memories_fts) VALUES('rebuild');")

    # ------------------------------------------------------------------
    # Conversations & Messages
    # ------------------------------------------------------------------

    def create_conversation(
        self,
        title: str = "New Chat",
        *,
        conversation_id: str | None = None,
    ) -> ConversationRecord:
        """Create and persist a new conversation thread."""
        conv_id = conversation_id or str(uuid.uuid4())
        now = _utc_now_iso()
        cleaned_title = title.strip() or "New Chat"
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO conversations (id, title, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                """,
                (conv_id, cleaned_title, now, now),
            )
        return ConversationRecord(
            id=conv_id,
            title=cleaned_title,
            created_at=now,
            updated_at=now,
        )

    def get_conversation(self, conversation_id: str) -> ConversationRecord | None:
        """Fetch a single conversation by ID, or None if it does not exist."""
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, title, summary, summarized_message_count, created_at, updated_at
                FROM conversations
                WHERE id = ?
                """,
                (conversation_id,),
            ).fetchone()
        return ConversationRecord(**dict(row)) if row is not None else None

    def list_conversations(self, *, limit: int = 50) -> list[ConversationRecord]:
        """Return recent conversations ordered by most recently updated."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, title, summary, summarized_message_count, created_at, updated_at
                FROM conversations
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [ConversationRecord(**dict(row)) for row in rows]

    def update_conversation_summary(
        self,
        conversation_id: str,
        summary: str,
        summarized_message_count: int,
    ) -> None:
        """Persist a rolling summary and the message count it already covers."""
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE conversations
                SET summary = ?, summarized_message_count = ?
                WHERE id = ?
                """,
                (summary.strip(), max(0, int(summarized_message_count)), conversation_id),
            )

    def count_messages(self, conversation_id: str) -> int:
        """Return total persisted messages in a conversation."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM messages WHERE conversation_id = ?",
                (conversation_id,),
            ).fetchone()
        return int(row["cnt"]) if row is not None else 0

    def get_recent_messages(
        self,
        conversation_id: str,
        *,
        limit: int = 16,
    ) -> list[StoredMessage]:
        """Fetch the most recent N messages in chronological order."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, conversation_id, role, content, created_at
                FROM messages
                WHERE conversation_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (conversation_id, limit),
            ).fetchall()
        return [StoredMessage(**dict(row)) for row in reversed(rows)]

    def get_messages_slice(
        self,
        conversation_id: str,
        *,
        offset: int = 0,
        limit: int = 50,
    ) -> list[StoredMessage]:
        """Fetch an offset chronological slice of messages for summarization."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, conversation_id, role, content, created_at
                FROM messages
                WHERE conversation_id = ?
                ORDER BY id ASC
                LIMIT ? OFFSET ?
                """,
                (conversation_id, limit, max(0, offset)),
            ).fetchall()
        return [StoredMessage(**dict(row)) for row in rows]

    def add_message(
        self,
        conversation_id: str,
        role: Literal["system", "user", "assistant"],
        content: str,
    ) -> StoredMessage:
        """Append a message to an existing conversation."""
        cleaned = content.strip()
        if not cleaned:
            raise ValueError("Message content cannot be empty.")
        now = _utc_now_iso()
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO messages (conversation_id, role, content, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (conversation_id, role, cleaned, now),
            )
            conn.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            message_id = int(cursor.lastrowid)
        return StoredMessage(
            id=message_id,
            conversation_id=conversation_id,
            role=role,
            content=cleaned,
            created_at=now,
        )

    def get_messages(
        self,
        conversation_id: str,
        *,
        limit: int = 100,
    ) -> list[StoredMessage]:
        """Fetch messages in chronological order for a conversation."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, conversation_id, role, content, created_at
                FROM messages
                WHERE conversation_id = ?
                ORDER BY id ASC
                LIMIT ?
                """,
                (conversation_id, limit),
            ).fetchall()
        return [StoredMessage(**dict(row)) for row in rows]

    def delete_conversation(self, conversation_id: str) -> bool:
        """Delete a conversation and cascade-delete all of its messages."""
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM conversations WHERE id = ?",
                (conversation_id,),
            )
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Structured 7-Domain User Profile
    # ------------------------------------------------------------------

    def upsert_trait(
        self,
        domain: ProfileDomain,
        key: str,
        value: str,
        *,
        confidence: ConfidenceLevel = "tentatively_inferred",
        source: TraitSource = "inferred",
    ) -> ProfileTrait:
        """Insert or update a structured user trait with confidence and provenance."""
        cleaned_key = key.strip()
        cleaned_value = value.strip()
        if not cleaned_key or not cleaned_value:
            raise ValueError("Trait key and value cannot be empty.")
        now = _utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO profile_traits (
                    domain, trait_key, value, confidence, source, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(domain, trait_key) DO UPDATE SET
                    value = excluded.value,
                    confidence = excluded.confidence,
                    source = excluded.source,
                    updated_at = excluded.updated_at
                """,
                (domain, cleaned_key, cleaned_value, confidence, source, now),
            )
        return ProfileTrait(
            domain=domain,
            key=cleaned_key,
            value=cleaned_value,
            confidence=confidence,
            source=source,
            updated_at=now,
        )

    def get_profile(self, *, domain: ProfileDomain | None = None) -> list[ProfileTrait]:
        """List stored user profile traits, optionally filtered by one domain."""
        with self._connect() as conn:
            if domain is not None:
                rows = conn.execute(
                    """
                    SELECT domain, trait_key AS key, value, confidence, source, updated_at
                    FROM profile_traits
                    WHERE domain = ?
                    ORDER BY trait_key ASC
                    """,
                    (domain,),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT domain, trait_key AS key, value, confidence, source, updated_at
                    FROM profile_traits
                    ORDER BY domain ASC, trait_key ASC
                    """
                ).fetchall()
        return [ProfileTrait(**dict(row)) for row in rows]

    def delete_trait(self, domain: ProfileDomain, key: str) -> bool:
        """Remove a specific trait from the user profile."""
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM profile_traits WHERE domain = ? AND trait_key = ?",
                (domain, key.strip()),
            )
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Long-Term Memories
    # ------------------------------------------------------------------

    def add_memory(
        self,
        content: str,
        *,
        category: str = "general",
        source: TraitSource = "user_provided",
        confidence: ConfidenceLevel = "explicitly_confirmed",
        embedding: list[float] | None = None,
    ) -> MemoryItem:
        """Store a long-term memory entry with optional embedding vector."""
        cleaned = content.strip()
        if not cleaned:
            raise ValueError("Memory content cannot be empty.")
        now = _utc_now_iso()
        emb_json = json.dumps(embedding) if embedding is not None else None
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO memories (
                    content, category, source, confidence, embedding_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (cleaned, category.strip() or "general", source, confidence, emb_json, now),
            )
            memory_id = int(cursor.lastrowid)
        return MemoryItem(
            id=memory_id,
            content=cleaned,
            category=category.strip() or "general",
            source=source,
            confidence=confidence,
            embedding=embedding,
            created_at=now,
        )

    @staticmethod
    def _row_to_memory(row: sqlite3.Row) -> MemoryItem:
        emb_raw = row["embedding_json"]
        return MemoryItem(
            id=row["id"],
            content=row["content"],
            category=row["category"],
            source=row["source"],
            confidence=row["confidence"],
            embedding=json.loads(emb_raw) if emb_raw else None,
            created_at=row["created_at"],
        )

    @staticmethod
    def _build_fts_query(raw_query: str) -> str:
        tokens = re.findall(r"[A-Za-z0-9_]+", raw_query)
        if not tokens:
            return ""
        return " OR ".join(f'"{token}"' for token in tokens)

    def list_memories(self, *, limit: int = 50) -> list[MemoryItem]:
        """Return recent stored memories (newest first)."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, content, category, source, confidence, embedding_json, created_at
                FROM memories
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [self._row_to_memory(row) for row in rows]

    def list_memories_with_embeddings(self, *, limit: int = 500) -> list[MemoryItem]:
        """Return recent memories that have vector embeddings for semantic scoring."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, content, category, source, confidence, embedding_json, created_at
                FROM memories
                WHERE embedding_json IS NOT NULL
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [self._row_to_memory(row) for row in rows]

    def search_memories_fts(
        self,
        query: str,
        *,
        limit: int = 10,
    ) -> list[tuple[MemoryItem, float]]:
        """Keyword search using SQLite FTS5 BM25 ranking normalized into (0, 1)."""
        fts_query = self._build_fts_query(query)
        if not fts_query:
            return []
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    m.id,
                    m.content,
                    m.category,
                    m.source,
                    m.confidence,
                    m.embedding_json,
                    m.created_at,
                    bm25(memories_fts) AS rank
                FROM memories_fts
                JOIN memories AS m ON m.id = memories_fts.rowid
                WHERE memories_fts MATCH ?
                ORDER BY rank ASC
                LIMIT ?
                """,
                (fts_query, limit),
            ).fetchall()
        results: list[tuple[MemoryItem, float]] = []
        for row in rows:
            relevance = max(0.0, -float(row["rank"]))
            normalized_score = relevance / (1.0 + relevance) if relevance > 0.0 else 0.1
            results.append((self._row_to_memory(row), normalized_score))
        return results

    def update_memory(
        self,
        memory_id: int,
        *,
        content: str | None = None,
        category: str | None = None,
    ) -> MemoryItem | None:
        """Edit an existing memory's text or category cleanly (updating FTS5 via trigger)."""
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, content, category, source, confidence, embedding_json, created_at
                FROM memories
                WHERE id = ?
                """,
                (memory_id,),
            ).fetchone()
            if row is None:
                return None

            new_content = row["content"] if content is None else content.strip()
            new_category = row["category"] if category is None else (category.strip() or "general")
            if not new_content:
                raise ValueError("Memory content cannot be empty.")

            # Clear cached embedding when content changes so retrieval doesn't use stale vectors
            new_embedding = None if content is not None else row["embedding_json"]
            conn.execute(
                """
                UPDATE memories
                SET content = ?, category = ?, embedding_json = ?
                WHERE id = ?
                """,
                (new_content, new_category, new_embedding, memory_id),
            )
            updated = conn.execute(
                """
                SELECT id, content, category, source, confidence, embedding_json, created_at
                FROM memories
                WHERE id = ?
                """,
                (memory_id,),
            ).fetchone()
        return self._row_to_memory(updated) if updated is not None else None

    def delete_memory(self, memory_id: int) -> bool:
        """Delete a memory by ID."""
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Context & Project Boundaries
    # ------------------------------------------------------------------

    def set_boundary(
        self,
        name: str,
        reason: str,
        *,
        active: bool = True,
    ) -> ContextBoundary:
        """Record or update an excluded project/context boundary."""
        cleaned_name = name.strip()
        cleaned_reason = reason.strip()
        if not cleaned_name or not cleaned_reason:
            raise ValueError("Boundary name and reason cannot be empty.")
        now = _utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO context_boundaries (name, reason, active, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(name) DO UPDATE SET
                    reason = excluded.reason,
                    active = excluded.active
                """,
                (cleaned_name, cleaned_reason, int(active), now),
            )
        return ContextBoundary(
            name=cleaned_name,
            reason=cleaned_reason,
            active=active,
            created_at=now,
        )

    def list_boundaries(self, *, active_only: bool = True) -> list[ContextBoundary]:
        """Return context boundaries (active only by default)."""
        query = "SELECT name, reason, active, created_at FROM context_boundaries"
        if active_only:
            query += " WHERE active = 1"
        query += " ORDER BY name ASC"
        with self._connect() as conn:
            rows = conn.execute(query).fetchall()
        return [
            ContextBoundary(
                name=row["name"],
                reason=row["reason"],
                active=bool(row["active"]),
                created_at=row["created_at"],
            )
            for row in rows
        ]

    def delete_boundary(self, name: str) -> bool:
        """Remove a context boundary by name."""
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM context_boundaries WHERE name = ?",
                (name.strip(),),
            )
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Feedback Events & Behavioral Rules (Phase 6)
    # ------------------------------------------------------------------

    def add_feedback(
        self,
        *,
        user_prompt: str,
        assistant_reply: str,
        rating: FeedbackRating,
        correction_note: str | None = None,
        conversation_id: str | None = None,
    ) -> FeedbackEvent:
        """Record a user feedback event for auditing and reflection."""
        cleaned_prompt = user_prompt.strip()
        cleaned_reply = assistant_reply.strip()
        if not cleaned_prompt or not cleaned_reply:
            raise ValueError("Feedback prompt and reply cannot be empty.")
        cleaned_note = correction_note.strip() if correction_note else None
        now = _utc_now_iso()
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO feedback_events (
                    conversation_id, user_prompt, assistant_reply,
                    rating, correction_note, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    conversation_id,
                    cleaned_prompt,
                    cleaned_reply,
                    rating,
                    cleaned_note or None,
                    now,
                ),
            )
            feedback_id = int(cursor.lastrowid)
        return FeedbackEvent(
            id=feedback_id,
            conversation_id=conversation_id,
            user_prompt=cleaned_prompt,
            assistant_reply=cleaned_reply,
            rating=rating,
            correction_note=cleaned_note or None,
            created_at=now,
        )

    def list_feedback(self, *, limit: int = 50) -> list[FeedbackEvent]:
        """Return recent feedback events (newest first)."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, conversation_id, user_prompt, assistant_reply,
                       rating, correction_note, created_at
                FROM feedback_events
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [FeedbackEvent(**dict(row)) for row in rows]

    def add_behavioral_rule(
        self,
        rule_text: str,
        *,
        scope: RuleScope = "general",
        confidence: float = 0.75,
        status: RuleStatus = "candidate",
        source_feedback_id: int | None = None,
    ) -> BehavioralRule:
        """Persist a new learned behavioral rule."""
        cleaned = rule_text.strip()
        if not cleaned:
            raise ValueError("Rule text cannot be empty.")
        clamped_conf = max(0.0, min(1.0, float(confidence)))
        now = _utc_now_iso()
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO behavioral_rules (
                    rule_text, scope, confidence, evidence_count,
                    status, source_feedback_id, created_at, updated_at
                )
                VALUES (?, ?, ?, 1, ?, ?, ?, ?)
                """,
                (cleaned, scope, clamped_conf, status, source_feedback_id, now, now),
            )
            rule_id = int(cursor.lastrowid)
        return BehavioralRule(
            id=rule_id,
            rule_text=cleaned,
            scope=scope,
            confidence=clamped_conf,
            evidence_count=1,
            status=status,
            source_feedback_id=source_feedback_id,
            created_at=now,
            updated_at=now,
        )

    def list_behavioral_rules(
        self,
        *,
        status: RuleStatus | None = None,
        limit: int = 50,
    ) -> list[BehavioralRule]:
        """Return behavioral rules sorted by confidence and evidence."""
        with self._connect() as conn:
            if status is not None:
                rows = conn.execute(
                    """
                    SELECT id, rule_text, scope, confidence, evidence_count,
                           status, source_feedback_id, created_at, updated_at
                    FROM behavioral_rules
                    WHERE status = ?
                    ORDER BY confidence DESC, evidence_count DESC, id DESC
                    LIMIT ?
                    """,
                    (status, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, rule_text, scope, confidence, evidence_count,
                           status, source_feedback_id, created_at, updated_at
                    FROM behavioral_rules
                    ORDER BY confidence DESC, evidence_count DESC, id DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
        return [BehavioralRule(**dict(row)) for row in rows]

    def reinforce_behavioral_rule(
        self,
        rule_id: int,
        *,
        confidence_delta: float = 0.1,
        promote_to_approved: bool = False,
    ) -> BehavioralRule | None:
        """Increment evidence count and adjust confidence on an existing rule."""
        now = _utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, rule_text, scope, confidence, evidence_count,
                       status, source_feedback_id, created_at, updated_at
                FROM behavioral_rules
                WHERE id = ?
                """,
                (rule_id,),
            ).fetchone()
            if row is None:
                return None
            new_conf = max(0.05, min(0.99, float(row["confidence"]) + confidence_delta))
            new_count = int(row["evidence_count"]) + 1
            new_status = "approved" if promote_to_approved else row["status"]
            conn.execute(
                """
                UPDATE behavioral_rules
                SET confidence = ?, evidence_count = ?, status = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_conf, new_count, new_status, now, rule_id),
            )
        return BehavioralRule(
            id=row["id"],
            rule_text=row["rule_text"],
            scope=row["scope"],
            confidence=new_conf,
            evidence_count=new_count,
            status=new_status,
            source_feedback_id=row["source_feedback_id"],
            created_at=row["created_at"],
            updated_at=now,
        )

    def update_behavioral_rule(
        self,
        rule_id: int,
        *,
        rule_text: str | None = None,
        scope: RuleScope | None = None,
        status: RuleStatus | None = None,
    ) -> BehavioralRule | None:
        """Edit a behavioral rule's wording, scope, or approval status."""
        now = _utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, rule_text, scope, confidence, evidence_count,
                       status, source_feedback_id, created_at, updated_at
                FROM behavioral_rules
                WHERE id = ?
                """,
                (rule_id,),
            ).fetchone()
            if row is None:
                return None
            next_text = rule_text.strip() if rule_text is not None else row["rule_text"]
            if not next_text:
                raise ValueError("Rule text cannot be empty.")
            next_scope = scope if scope is not None else row["scope"]
            next_status = status if status is not None else row["status"]
            conn.execute(
                """
                UPDATE behavioral_rules
                SET rule_text = ?, scope = ?, status = ?, updated_at = ?
                WHERE id = ?
                """,
                (next_text, next_scope, next_status, now, rule_id),
            )
        return BehavioralRule(
            id=row["id"],
            rule_text=next_text,
            scope=next_scope,
            confidence=row["confidence"],
            evidence_count=row["evidence_count"],
            status=next_status,
            source_feedback_id=row["source_feedback_id"],
            created_at=row["created_at"],
            updated_at=now,
        )

    def delete_behavioral_rule(self, rule_id: int) -> bool:
        """Delete a behavioral rule permanently."""
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM behavioral_rules WHERE id = ?", (rule_id,))
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Persistent Projects & Tasks
    # ------------------------------------------------------------------

    @staticmethod
    def _recompute_project_progress(conn: sqlite3.Connection, project_id: int) -> None:
        row = conn.execute(
            """
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END), 0) AS finished
            FROM tasks
            WHERE project_id = ?
            """,
            (project_id,),
        ).fetchone()
        if row is None or int(row["total"]) == 0:
            return
        pct = round((int(row["finished"]) / int(row["total"])) * 100)
        next_status = "completed" if pct == 100 else "active"
        conn.execute(
            """
            UPDATE projects
            SET progress_pct = ?, status = CASE WHEN status = 'paused' THEN status ELSE ? END,
                updated_at = ?
            WHERE id = ?
            """,
            (pct, next_status, _utc_now_iso(), project_id),
        )

    def create_project(
        self,
        title: str,
        *,
        description: str = "",
        status: ProjectStatus = "active",
        progress_pct: int = 0,
    ) -> ProjectItem:
        """Create a persistent user project or goal."""
        cleaned_title = title.strip()
        if not cleaned_title:
            raise ValueError("Project title cannot be empty.")
        now = _utc_now_iso()
        pct = max(0, min(100, int(progress_pct)))
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO projects (
                    title, description, status, progress_pct, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (cleaned_title, description.strip(), status, pct, now, now),
            )
            project_id = int(cursor.lastrowid)
        return ProjectItem(
            id=project_id,
            title=cleaned_title,
            description=description.strip(),
            status=status,
            progress_pct=pct,
            created_at=now,
            updated_at=now,
        )

    def list_projects(self, *, status: ProjectStatus | None = None) -> list[ProjectItem]:
        """List projects ordered by most recently updated."""
        with self._connect() as conn:
            if status is not None:
                rows = conn.execute(
                    """
                    SELECT id, title, description, status, progress_pct, created_at, updated_at
                    FROM projects
                    WHERE status = ?
                    ORDER BY updated_at DESC, id DESC
                    """,
                    (status,),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT id, title, description, status, progress_pct, created_at, updated_at
                    FROM projects
                    ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
                             updated_at DESC, id DESC
                    """
                ).fetchall()
        return [ProjectItem(**dict(row)) for row in rows]

    def update_project(
        self,
        project_id: int,
        *,
        title: str | None = None,
        description: str | None = None,
        status: ProjectStatus | None = None,
        progress_pct: int | None = None,
    ) -> ProjectItem | None:
        """Update an existing project's details or status."""
        now = _utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, title, description, status, progress_pct, created_at, updated_at
                FROM projects
                WHERE id = ?
                """,
                (project_id,),
            ).fetchone()
            if row is None:
                return None
            next_title = title.strip() if title is not None else row["title"]
            if not next_title:
                raise ValueError("Project title cannot be empty.")
            next_desc = description.strip() if description is not None else row["description"]
            next_status = status if status is not None else row["status"]
            next_pct = (
                max(0, min(100, int(progress_pct)))
                if progress_pct is not None
                else int(row["progress_pct"])
            )
            conn.execute(
                """
                UPDATE projects
                SET title = ?, description = ?, status = ?, progress_pct = ?, updated_at = ?
                WHERE id = ?
                """,
                (next_title, next_desc, next_status, next_pct, now, project_id),
            )
        return ProjectItem(
            id=row["id"],
            title=next_title,
            description=next_desc,
            status=next_status,
            progress_pct=next_pct,
            created_at=row["created_at"],
            updated_at=now,
        )

    def delete_project(self, project_id: int) -> bool:
        """Delete a project and cascade-delete its tasks."""
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        return cursor.rowcount > 0

    def create_task(
        self,
        title: str,
        *,
        project_id: int | None = None,
        due_date: str | None = None,
    ) -> TaskItem:
        """Create an actionable task, optionally attached to a project."""
        cleaned = title.strip()
        if not cleaned:
            raise ValueError("Task title cannot be empty.")
        now = _utc_now_iso()
        cleaned_due = due_date.strip() if due_date and due_date.strip() else None
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO tasks (project_id, title, done, due_date, created_at, updated_at)
                VALUES (?, ?, 0, ?, ?, ?)
                """,
                (project_id, cleaned, cleaned_due, now, now),
            )
            task_id = int(cursor.lastrowid)
            if project_id is not None:
                self._recompute_project_progress(conn, project_id)
        return TaskItem(
            id=task_id,
            project_id=project_id,
            title=cleaned,
            done=False,
            due_date=cleaned_due,
            created_at=now,
            updated_at=now,
        )

    def list_tasks(
        self,
        *,
        project_id: int | None = None,
        include_done: bool = True,
    ) -> list[TaskItem]:
        """List tasks ordered with open tasks first."""
        clauses: list[str] = []
        params: list[object] = []
        if project_id is not None:
            clauses.append("project_id = ?")
            params.append(project_id)
        if not include_done:
            clauses.append("done = 0")
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT id, project_id, title, done, due_date, created_at, updated_at
                FROM tasks
                {where_sql}
                ORDER BY done ASC, id DESC
                """,
                tuple(params),
            ).fetchall()
        return [
            TaskItem(
                id=r["id"],
                project_id=r["project_id"],
                title=r["title"],
                done=bool(r["done"]),
                due_date=r["due_date"],
                created_at=r["created_at"],
                updated_at=r["updated_at"],
            )
            for r in rows
        ]

    def update_task(
        self,
        task_id: int,
        *,
        title: str | None = None,
        done: bool | None = None,
        due_date: str | None = None,
    ) -> TaskItem | None:
        """Toggle completion or edit a task and recalculate parent project progress."""
        now = _utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, project_id, title, done, due_date, created_at, updated_at
                FROM tasks
                WHERE id = ?
                """,
                (task_id,),
            ).fetchone()
            if row is None:
                return None
            next_title = title.strip() if title is not None else row["title"]
            if not next_title:
                raise ValueError("Task title cannot be empty.")
            next_done = int(bool(done)) if done is not None else int(row["done"])
            next_due = due_date.strip() if due_date is not None else row["due_date"]
            conn.execute(
                """
                UPDATE tasks
                SET title = ?, done = ?, due_date = ?, updated_at = ?
                WHERE id = ?
                """,
                (next_title, next_done, next_due, now, task_id),
            )
            if row["project_id"] is not None:
                self._recompute_project_progress(conn, int(row["project_id"]))
        return TaskItem(
            id=row["id"],
            project_id=row["project_id"],
            title=next_title,
            done=bool(next_done),
            due_date=next_due,
            created_at=row["created_at"],
            updated_at=now,
        )

    def delete_task(self, task_id: int) -> bool:
        """Delete a task and refresh parent project progress."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT project_id FROM tasks WHERE id = ?",
                (task_id,),
            ).fetchone()
            if row is None:
                return False
            cursor = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
            if row["project_id"] is not None:
                self._recompute_project_progress(conn, int(row["project_id"]))
        return cursor.rowcount > 0

    # ------------------------------------------------------------------
    # Music Helper Progress, Attempts & Practice Goals
    # ------------------------------------------------------------------

    def record_music_attempt(
        self,
        *,
        lesson_id: str,
        instrument: str,
        level: str,
        title: str,
        status: str,
        score: int,
        confidence: float,
        issues: list[str],
        feedback_summary: str,
        mastered_now: bool,
    ) -> MusicProgressItem:
        """Record an attempt and mark lesson mastered ONLY on demonstrated pass."""
        now = _utc_now_iso()
        clamped_score = max(0, min(100, int(score)))
        clean_issues = [item.strip() for item in issues if item.strip()][:5]

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO music_attempts (
                    lesson_id, instrument, status, score, confidence,
                    issues_json, feedback_summary, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    lesson_id,
                    instrument,
                    status,
                    clamped_score,
                    float(confidence),
                    json.dumps(clean_issues),
                    feedback_summary.strip(),
                    now,
                ),
            )

            existing = conn.execute(
                """
                SELECT attempts_count, best_score, mastered, improvement_areas_json
                FROM music_progress
                WHERE lesson_id = ?
                """,
                (lesson_id,),
            ).fetchone()

            if existing is None:
                attempts_count = 1
                best_score = clamped_score
                mastered = bool(mastered_now)
                areas = clean_issues
                conn.execute(
                    """
                    INSERT INTO music_progress (
                        lesson_id, instrument, level, title, attempts_count,
                        best_score, mastered, last_status, improvement_areas_json,
                        last_practised_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lesson_id,
                        instrument,
                        level,
                        title,
                        attempts_count,
                        best_score,
                        int(mastered),
                        status,
                        json.dumps(areas),
                        now,
                    ),
                )
            else:
                attempts_count = int(existing["attempts_count"]) + 1
                best_score = max(int(existing["best_score"]), clamped_score)
                mastered = bool(existing["mastered"]) or bool(mastered_now)
                prior_areas = json.loads(existing["improvement_areas_json"] or "[]")
                areas = clean_issues if status != "passed" else (
                    [] if mastered_now else prior_areas
                )
                conn.execute(
                    """
                    UPDATE music_progress
                    SET attempts_count = ?, best_score = ?, mastered = ?, last_status = ?,
                        improvement_areas_json = ?, last_practised_at = ?
                    WHERE lesson_id = ?
                    """,
                    (
                        attempts_count,
                        best_score,
                        int(mastered),
                        status,
                        json.dumps(areas),
                        now,
                        lesson_id,
                    ),
                )

        return MusicProgressItem(
            lesson_id=lesson_id,
            instrument=instrument,
            level=level,
            title=title,
            attempts_count=attempts_count,
            best_score=best_score,
            mastered=mastered,
            last_status=status,
            improvement_areas=areas,
            last_practised_at=now,
        )

    def list_music_progress(self, instrument: str | None = None) -> list[MusicProgressItem]:
        """List saved Music Helper progress rows."""
        query = (
            "SELECT lesson_id, instrument, level, title, attempts_count, best_score, "
            "mastered, last_status, improvement_areas_json, last_practised_at "
            "FROM music_progress"
        )
        params: list[object] = []
        if instrument is not None:
            query += " WHERE instrument = ?"
            params.append(instrument)
        query += " ORDER BY last_practised_at DESC"
        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
        return [
            MusicProgressItem(
                lesson_id=r["lesson_id"],
                instrument=r["instrument"],
                level=r["level"],
                title=r["title"],
                attempts_count=int(r["attempts_count"]),
                best_score=int(r["best_score"]),
                mastered=bool(r["mastered"]),
                last_status=r["last_status"],
                improvement_areas=json.loads(r["improvement_areas_json"] or "[]"),
                last_practised_at=r["last_practised_at"],
            )
            for r in rows
        ]

    def list_music_attempts(
        self,
        *,
        instrument: str | None = None,
        limit: int = 15,
    ) -> list[MusicAttemptItem]:
        """List recent Music Helper attempts newest-first."""
        query = (
            "SELECT id, lesson_id, instrument, status, score, confidence, "
            "issues_json, feedback_summary, created_at FROM music_attempts"
        )
        params: list[object] = []
        if instrument is not None:
            query += " WHERE instrument = ?"
            params.append(instrument)
        query += " ORDER BY id DESC LIMIT ?"
        params.append(max(1, limit))
        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
        return [
            MusicAttemptItem(
                id=int(r["id"]),
                lesson_id=r["lesson_id"],
                instrument=r["instrument"],
                status=r["status"],
                score=int(r["score"]),
                confidence=float(r["confidence"]),
                issues=json.loads(r["issues_json"] or "[]"),
                feedback_summary=r["feedback_summary"],
                created_at=r["created_at"],
            )
            for r in rows
        ]

    def create_music_goal(
        self,
        instrument: str,
        goal_text: str,
        *,
        target_date: str | None = None,
    ) -> MusicGoalItem:
        """Create a user-selected Music Helper practice goal."""
        cleaned = goal_text.strip()
        if not cleaned:
            raise ValueError("Practice goal text cannot be empty.")
        now = _utc_now_iso()
        due = target_date.strip() if target_date else None
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO music_goals (instrument, goal_text, target_date, done,
                    created_at, updated_at)
                VALUES (?, ?, ?, 0, ?, ?)
                """,
                (instrument, cleaned, due, now, now),
            )
            goal_id = int(cursor.lastrowid)
        return MusicGoalItem(
            id=goal_id,
            instrument=instrument,
            goal_text=cleaned,
            target_date=due,
            done=False,
            created_at=now,
            updated_at=now,
        )

    def list_music_goals(self, instrument: str | None = None) -> list[MusicGoalItem]:
        """Return saved practice goals ordered active-first."""
        query = (
            "SELECT id, instrument, goal_text, target_date, done, created_at, updated_at "
            "FROM music_goals"
        )
        params: list[object] = []
        if instrument is not None:
            query += " WHERE instrument = ?"
            params.append(instrument)
        query += " ORDER BY done ASC, id DESC"
        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
        return [
            MusicGoalItem(
                id=int(r["id"]),
                instrument=r["instrument"],
                goal_text=r["goal_text"],
                target_date=r["target_date"],
                done=bool(r["done"]),
                created_at=r["created_at"],
                updated_at=r["updated_at"],
            )
            for r in rows
        ]

    def update_music_goal(
        self,
        goal_id: int,
        *,
        done: bool | None = None,
        goal_text: str | None = None,
    ) -> MusicGoalItem | None:
        """Toggle completion or edit a music practice goal."""
        now = _utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, instrument, goal_text, target_date, done, created_at
                FROM music_goals WHERE id = ?
                """,
                (goal_id,),
            ).fetchone()
            if row is None:
                return None
            next_text = goal_text.strip() if goal_text is not None else row["goal_text"]
            if not next_text:
                raise ValueError("Practice goal text cannot be empty.")
            next_done = int(bool(done)) if done is not None else int(row["done"])
            conn.execute(
                "UPDATE music_goals SET goal_text = ?, done = ?, updated_at = ? WHERE id = ?",
                (next_text, next_done, now, goal_id),
            )
        return MusicGoalItem(
            id=int(row["id"]),
            instrument=row["instrument"],
            goal_text=next_text,
            target_date=row["target_date"],
            done=bool(next_done),
            created_at=row["created_at"],
            updated_at=now,
        )

    def delete_music_goal(self, goal_id: int) -> bool:
        """Remove a music practice goal."""
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM music_goals WHERE id = ?", (goal_id,))
        return cursor.rowcount > 0
