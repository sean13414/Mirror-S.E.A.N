"""Persistent memory and structured user model package for S.E.A.N."""

from sean_core.memory.embeddings import (
    EmbeddingError,
    EmbeddingProvider,
    GeminiEmbeddingProvider,
    NullEmbeddingProvider,
    OllamaEmbeddingProvider,
    cosine_similarity,
    create_embedding_provider,
)
from sean_core.memory.models import (
    BehavioralRule,
    ConfidenceLevel,
    ContextBoundary,
    ConversationRecord,
    FeedbackEvent,
    FeedbackRating,
    MemoryItem,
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
from sean_core.memory.retriever import MemoryRetriever, RetrievedMemory
from sean_core.memory.seeder import ProfileSeedBundle, import_profile_json
from sean_core.memory.store import MemoryStore

__all__ = [
    "BehavioralRule",
    "ConfidenceLevel",
    "ContextBoundary",
    "ConversationRecord",
    "EmbeddingError",
    "EmbeddingProvider",
    "FeedbackEvent",
    "FeedbackRating",
    "GeminiEmbeddingProvider",
    "MemoryItem",
    "MemoryRetriever",
    "MemoryStore",
    "NullEmbeddingProvider",
    "OllamaEmbeddingProvider",
    "ProfileDomain",
    "ProfileSeedBundle",
    "ProfileTrait",
    "ProjectItem",
    "ProjectStatus",
    "RetrievedMemory",
    "RuleScope",
    "RuleStatus",
    "StoredMessage",
    "TaskItem",
    "TraitSource",
    "cosine_similarity",
    "create_embedding_provider",
    "import_profile_json",
]
