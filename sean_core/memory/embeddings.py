"""Pluggable embedding providers and pure-Python vector math (no NumPy/PyTorch)."""

import math
from abc import ABC, abstractmethod
from typing import Any

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from config.settings import Settings


class EmbeddingError(RuntimeError):
    """Raised when an embedding backend fails to vectorize text."""


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity in [-1.0, 1.0] safely without external ML libraries."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=True))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class EmbeddingProvider(ABC):
    """Contract for generating compact vector embeddings from text."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Short identifier for this embedding backend."""

    @abstractmethod
    async def embed(self, text: str) -> list[float]:
        """Return an embedding vector for the given text."""


class NullEmbeddingProvider(EmbeddingProvider):
    """Offline/disabled embedder that lets hybrid search fall back to FTS5."""

    @property
    def provider_name(self) -> str:
        return "none"

    async def embed(self, text: str) -> list[float]:
        return []


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Free-tier Gemini embeddings truncated to 256 dims to save RAM and storage."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-embedding-001",
        output_dimensionality: int | None = 256,
        client: Any | None = None,
    ) -> None:
        cleaned_key = api_key.strip()
        if not cleaned_key and client is None:
            raise EmbeddingError("Gemini API key is required for Gemini embeddings.")
        self._model = model
        self._dimensions = output_dimensionality
        self._client = client if client is not None else genai.Client(api_key=cleaned_key)

    @property
    def provider_name(self) -> str:
        return "gemini"

    async def embed(self, text: str) -> list[float]:
        cleaned = text.strip()
        if not cleaned:
            return []
        config = (
            types.EmbedContentConfig(output_dimensionality=self._dimensions)
            if self._dimensions is not None
            else None
        )
        try:
            response = await self._client.aio.models.embed_content(
                model=self._model,
                contents=cleaned,
                config=config,
            )
        except genai_errors.APIError as exc:
            raise EmbeddingError(f"Gemini embedding error ({exc.code}): {exc.message}") from exc
        except Exception as exc:
            raise EmbeddingError(f"Gemini embedding failed: {exc}") from exc

        embeddings = getattr(response, "embeddings", None) or []
        if not embeddings or not getattr(embeddings[0], "values", None):
            raise EmbeddingError("Gemini returned an empty embedding vector.")
        return [float(v) for v in embeddings[0].values]


class OllamaEmbeddingProvider(EmbeddingProvider):
    """Local or LAN Ollama embedder via `/api/embed`."""

    def __init__(
        self,
        *,
        base_url: str = "http://localhost:11434",
        model: str = "nomic-embed-text",
        timeout_seconds: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.strip().rstrip("/")
        self._model = model
        self._timeout = timeout_seconds
        self._transport = transport

    @property
    def provider_name(self) -> str:
        return "ollama"

    async def embed(self, text: str) -> list[float]:
        cleaned = text.strip()
        if not cleaned:
            return []
        try:
            async with httpx.AsyncClient(
                base_url=self._base_url,
                timeout=self._timeout,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    "/api/embed",
                    json={"model": self._model, "input": cleaned},
                )
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise EmbeddingError(f"Ollama embedding request failed: {exc}") from exc

        data = response.json()
        embeddings = data.get("embeddings") or []
        if not embeddings or not embeddings[0]:
            raise EmbeddingError("Ollama returned an empty embedding vector.")
        return [float(v) for v in embeddings[0]]


def create_embedding_provider(settings: Settings) -> EmbeddingProvider:
    """Create the best available EmbeddingProvider without failing if keys are missing."""
    if settings.llm_provider == "ollama" and settings.ollama_base_url.strip():
        return OllamaEmbeddingProvider(
            base_url=settings.ollama_base_url,
            model=settings.ollama_embedding_model,
        )
    if settings.gemini_api_key is not None:
        return GeminiEmbeddingProvider(
            api_key=settings.gemini_api_key.get_secret_value(),
            model=settings.gemini_embedding_model,
        )
    return NullEmbeddingProvider()
