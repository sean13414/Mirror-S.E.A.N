"""Factory for building the active LLM provider from typed Settings."""

from config.settings import Settings
from sean_core.llm.base import LLMProvider, LLMProviderError
from sean_core.llm.gemini import GeminiProvider
from sean_core.llm.ollama import OllamaProvider


def create_llm_provider(settings: Settings) -> LLMProvider:
    """Instantiate the configured LLM backend or fail with an actionable message."""
    if settings.llm_provider == "gemini":
        if settings.gemini_api_key is None:
            raise LLMProviderError(
                "SEAN_GEMINI_API_KEY is missing. Copy `.env.example` to `.env` and add "
                "your free Google AI Studio key, or switch SEAN_LLM_PROVIDER=ollama."
            )
        return GeminiProvider(
            api_key=settings.gemini_api_key.get_secret_value(),
            model=settings.gemini_model,
        )

    if settings.llm_provider == "ollama":
        return OllamaProvider(
            base_url=settings.ollama_base_url,
            model=settings.ollama_model,
        )

    raise LLMProviderError(
        f"Provider '{settings.llm_provider}' is not implemented yet. "
        "Use 'gemini' or 'ollama'."
    )
