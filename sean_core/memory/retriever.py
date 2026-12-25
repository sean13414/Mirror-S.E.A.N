"""Hybrid memory retriever combining SQLite FTS5 keywords and vector similarity."""

from typing import Literal

from pydantic import BaseModel

from sean_core.memory.embeddings import (
    EmbeddingError,
    EmbeddingProvider,
    NullEmbeddingProvider,
    cosine_similarity,
)
from sean_core.memory.models import ConfidenceLevel, MemoryItem, TraitSource
from sean_core.memory.store import MemoryStore


class RetrievedMemory(BaseModel):
    """A recalled memory paired with its combined relevance score."""

    memory: MemoryItem
    score: float
    match_type: Literal["hybrid", "keyword", "semantic"]


class MemoryRetriever:
    """Saves memories with optional embeddings and recalls them via hybrid search."""

    def __init__(
        self,
        store: MemoryStore,
        embedder: EmbeddingProvider | None = None,
    ) -> None:
        self._store = store
        self._embedder: EmbeddingProvider = embedder or NullEmbeddingProvider()

    async def save_memory(
        self,
        content: str,
        *,
        category: str = "general",
        source: TraitSource = "user_provided",
        confidence: ConfidenceLevel = "explicitly_confirmed",
    ) -> MemoryItem:
        """Persist a memory, computing an embedding if online and gracefully degrading."""
        embedding: list[float] | None = None
        if self._embedder.provider_name != "none":
            try:
                vector = await self._embedder.embed(content)
                if vector:
                    embedding = vector
            except EmbeddingError:
                embedding = None

        return self._store.add_memory(
            content,
            category=category,
            source=source,
            confidence=confidence,
            embedding=embedding,
        )

    async def _embed_query_safe(self, query: str) -> list[float]:
        if self._embedder.provider_name == "none":
            return []
        try:
            return await self._embedder.embed(query)
        except EmbeddingError:
            return []

    async def recall(
        self,
        query: str,
        *,
        limit: int = 5,
        fts_weight: float = 0.4,
        vector_weight: float = 0.6,
        min_semantic_score: float = 0.25,
    ) -> list[RetrievedMemory]:
        """Recall the most relevant memories using FTS5 keywords + cosine similarity."""
        cleaned = query.strip()
        if not cleaned or limit <= 0:
            return []

        fts_hits = self._store.search_memories_fts(cleaned, limit=limit * 3)
        query_vec = await self._embed_query_safe(cleaned)

        candidates: dict[int, MemoryItem] = {}
        fts_scores: dict[int, float] = {}
        vec_scores: dict[int, float] = {}

        for mem, score in fts_hits:
            candidates[mem.id] = mem
            fts_scores[mem.id] = score

        if query_vec:
            for mem in self._store.list_memories_with_embeddings():
                if not mem.embedding:
                    continue
                sim = cosine_similarity(query_vec, mem.embedding)
                if sim >= min_semantic_score:
                    candidates[mem.id] = mem
                    vec_scores[mem.id] = sim

        if not candidates:
            return []

        use_hybrid = bool(vec_scores)
        ranked: list[RetrievedMemory] = []
        for mem_id, mem in candidates.items():
            f_score = fts_scores.get(mem_id, 0.0)
            v_score = vec_scores.get(mem_id, 0.0)

            if f_score > 0.0 and v_score > 0.0:
                match_type: Literal["hybrid", "keyword", "semantic"] = "hybrid"
            elif v_score > 0.0:
                match_type = "semantic"
            else:
                match_type = "keyword"

            combined = (
                (fts_weight * f_score) + (vector_weight * v_score)
                if use_hybrid
                else f_score
            )
            ranked.append(RetrievedMemory(memory=mem, score=combined, match_type=match_type))

        ranked.sort(key=lambda item: item.score, reverse=True)
        return ranked[:limit]
