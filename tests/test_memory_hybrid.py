"""Unit tests for Phase 2 Step 2.2 hybrid search (FTS5 + embeddings)."""

import asyncio
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from config.settings import Settings
from sean_core.memory import (
    EmbeddingError,
    EmbeddingProvider,
    GeminiEmbeddingProvider,
    MemoryRetriever,
    MemoryStore,
    NullEmbeddingProvider,
    OllamaEmbeddingProvider,
    cosine_similarity,
    create_embedding_provider,
)


class FakeSemanticEmbedder(EmbeddingProvider):
    """Maps concepts to tiny deterministic 3D vectors [hardware, python, ai]."""

    @property
    def provider_name(self) -> str:
        return "fake-semantic"

    async def embed(self, text: str) -> list[float]:
        lower = text.lower()
        hardware = 1.0 if any(w in lower for w in ("ram", "memory", "laptop", "cpu")) else 0.0
        python_score = 1.0 if any(w in lower for w in ("python", "sqlite", "code")) else 0.0
        ai_score = 1.0 if any(w in lower for w in ("sean", "agent", "gemini")) else 0.0
        return [hardware, python_score, ai_score]


class BrokenEmbedder(EmbeddingProvider):
    """Simulates an offline or rate-limited embedding backend."""

    @property
    def provider_name(self) -> str:
        return "broken"

    async def embed(self, text: str) -> list[float]:
        raise EmbeddingError("Network unreachable")


def test_cosine_similarity_handles_edge_cases() -> None:
    assert cosine_similarity([1.0, 0.0], [1.0, 0.0]) == pytest.approx(1.0)
    assert cosine_similarity([1.0, 0.0], [0.0, 1.0]) == pytest.approx(0.0)
    assert cosine_similarity([], []) == 0.0
    assert cosine_similarity([1.0, 2.0], [1.0]) == 0.0
    assert cosine_similarity([0.0, 0.0], [1.0, 1.0]) == 0.0


def test_embedding_provider_factory_and_adapters() -> None:
    no_key = Settings(_env_file=None, llm_provider="gemini", gemini_api_key=None)
    assert isinstance(create_embedding_provider(no_key), NullEmbeddingProvider)

    with_key = Settings(_env_file=None, llm_provider="gemini", gemini_api_key="test-key")
    assert isinstance(create_embedding_provider(with_key), GeminiEmbeddingProvider)

    ollama_cfg = Settings(_env_file=None, llm_provider="ollama")
    assert isinstance(create_embedding_provider(ollama_cfg), OllamaEmbeddingProvider)

    fake_client = SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(
                embed_content=lambda **_: _async_return(
                    SimpleNamespace(embeddings=[SimpleNamespace(values=[0.5, 0.25])])
                )
            )
        )
    )
    gem = GeminiEmbeddingProvider(api_key="ignored", client=fake_client)
    assert asyncio.run(gem.embed("hello")) == [0.5, 0.25]

    transport = httpx.MockTransport(
        lambda req: httpx.Response(200, json={"embeddings": [[0.1, 0.9]]})
    )
    oll = OllamaEmbeddingProvider(transport=transport)
    assert asyncio.run(oll.embed("hello")) == [0.1, 0.9]


async def _async_return(value: object) -> object:
    return value


def test_fts5_handles_punctuation_and_deletions(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "fts.db")
    mem1 = store.add_memory("Laptop uses an Intel Core i7-7820HQ with 8 GB RAM.")
    store.add_memory("PyCharm is installed on the D drive.")

    # Punctuation & FTS5 keywords like NOT/OR must never trigger syntax errors
    hits = store.search_memories_fts("How much RAM?! NOT OR + *")
    assert len(hits) == 1
    assert hits[0][0].id == mem1.id
    assert 0.0 < hits[0][1] < 1.0

    # Deleting from `memories` must immediately remove it from `memories_fts`
    assert store.delete_memory(mem1.id) is True
    assert store.search_memories_fts("RAM") == []


def test_hybrid_retriever_combines_keywords_and_semantic_meaning(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "hybrid.db")
    retriever = MemoryRetriever(store, embedder=FakeSemanticEmbedder())

    asyncio.run(retriever.save_memory("The user runs Windows 11 with 8 GB RAM."))
    asyncio.run(retriever.save_memory("S.E.A.N. is being built in Python with SQLite."))

    # Query has zero overlapping words ("laptop memory" vs "8 GB RAM"),
    # yet semantic similarity finds the hardware memory cleanly.
    results = asyncio.run(retriever.recall("laptop memory", limit=2))
    assert len(results) >= 1
    assert "8 GB RAM" in results[0].memory.content
    assert results[0].match_type == "semantic"


def test_hybrid_retriever_degrades_gracefully_when_offline(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "offline.db")
    retriever = MemoryRetriever(store, embedder=BrokenEmbedder())

    saved = asyncio.run(retriever.save_memory("Favorite storage drive is D drive."))
    assert saved.embedding is None

    # Even with a broken embedding API, FTS5 keyword recall still succeeds
    results = asyncio.run(retriever.recall("D drive"))
    assert len(results) == 1
    assert results[0].memory.id == saved.id
    assert results[0].match_type == "keyword"
