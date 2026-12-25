"""Unit tests for Phase 2 Step 2.1 SQLite MemoryStore."""

from pathlib import Path

import pytest

from sean_core.memory import MemoryStore


def test_conversations_and_messages_persist_across_reopen(tmp_path: Path) -> None:
    db_file = tmp_path / "sean.db"
    store = MemoryStore(db_file)

    conv = store.create_conversation("Architecture chat")
    store.add_message(conv.id, "user", "Explain SQLite WAL mode")
    store.add_message(conv.id, "assistant", "WAL allows concurrent reads while writing.")

    # Re-open from disk to simulate a full server restart
    reopened = MemoryStore(db_file)
    conversations = reopened.list_conversations()
    assert len(conversations) == 1
    assert conversations[0].id == conv.id
    assert conversations[0].title == "Architecture chat"

    messages = reopened.get_messages(conv.id)
    assert [(m.role, m.content) for m in messages] == [
        ("user", "Explain SQLite WAL mode"),
        ("assistant", "WAL allows concurrent reads while writing."),
    ]


def test_delete_conversation_cascades_messages(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")
    conv = store.create_conversation("Temp chat")
    store.add_message(conv.id, "user", "Hello")

    assert store.delete_conversation(conv.id) is True
    assert store.delete_conversation(conv.id) is False
    assert store.get_messages(conv.id) == []


def test_structured_profile_upsert_filter_and_delete(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")

    store.upsert_trait(
        "communication",
        "tone",
        "conversational and direct",
        confidence="explicitly_confirmed",
        source="user_provided",
    )
    store.upsert_trait(
        "learning",
        "style",
        "concept -> example -> experiment",
        confidence="strongly_observed",
        source="user_provided",
    )
    # Updating existing (domain, key) overwrites cleanly rather than duplicating
    store.upsert_trait(
        "communication",
        "tone",
        "conversational, direct, concise by default",
        confidence="explicitly_confirmed",
        source="user_provided",
    )

    comm_traits = store.get_profile(domain="communication")
    assert len(comm_traits) == 1
    assert comm_traits[0].value == "conversational, direct, concise by default"
    assert comm_traits[0].confidence == "explicitly_confirmed"

    all_traits = store.get_profile()
    assert len(all_traits) == 2

    assert store.delete_trait("communication", "tone") is True
    assert store.get_profile(domain="communication") == []


def test_memories_crud_and_validation(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")

    mem = store.add_memory(
        "Prefers building S.E.A.N. incrementally one module at a time.",
        category="preference",
        source="user_provided",
        confidence="explicitly_confirmed",
        embedding=[0.1, 0.25, -0.5],
    )
    assert mem.id >= 1
    assert mem.embedding == [0.1, 0.25, -0.5]

    listed = store.list_memories()
    assert len(listed) == 1
    assert listed[0].content == mem.content

    assert store.delete_memory(mem.id) is True
    assert store.list_memories() == []

    with pytest.raises(ValueError, match="empty"):
        store.add_memory("   ")


def test_context_boundaries_toggle_and_delete(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")

    store.set_boundary("ExampleFamilyProject", "Belongs to parents, not user's active project.")
    store.set_boundary("OldArchive", "Retired past experiment.", active=False)

    active_only = store.list_boundaries(active_only=True)
    assert [b.name for b in active_only] == ["ExampleFamilyProject"]

    all_boundaries = store.list_boundaries(active_only=False)
    assert [b.name for b in all_boundaries] == ["ExampleFamilyProject", "OldArchive"]

    assert store.delete_boundary("OldArchive") is True
    assert len(store.list_boundaries(active_only=False)) == 1


def test_rolling_summary_and_message_slices(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")
    conv = store.create_conversation("Long session")
    for idx in range(6):
        role = "user" if idx % 2 == 0 else "assistant"
        store.add_message(conv.id, role, f"msg-{idx}")

    assert store.count_messages(conv.id) == 6
    recent = store.get_recent_messages(conv.id, limit=3)
    assert [m.content for m in recent] == ["msg-3", "msg-4", "msg-5"]

    older_slice = store.get_messages_slice(conv.id, offset=0, limit=3)
    assert [m.content for m in older_slice] == ["msg-0", "msg-1", "msg-2"]

    store.update_conversation_summary(conv.id, "- Discussed msg-0..2", 3)
    updated = store.get_conversation(conv.id)
    assert updated is not None
    assert updated.summary == "- Discussed msg-0..2"
    assert updated.summarized_message_count == 3


def test_projects_and_tasks_crud_and_progress_sync(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "sean.db")
    proj = store.create_project("MIRROR Upgrades", description="5 upgrades")
    assert proj.progress_pct == 0

    t1 = store.create_task("Auto memory", project_id=proj.id)
    t2 = store.create_task("Python sandbox", project_id=proj.id)
    assert len(store.list_tasks(project_id=proj.id)) == 2

    store.update_task(t1.id, done=True)
    refreshed = store.list_projects()[0]
    assert refreshed.progress_pct == 50

    store.update_task(t2.id, done=True)
    refreshed = store.list_projects()[0]
    assert refreshed.progress_pct == 100

    assert store.delete_task(t1.id) is True
    assert len(store.list_tasks(project_id=proj.id)) == 1
    assert store.delete_project(proj.id) is True
    assert store.list_projects() == []

