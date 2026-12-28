"""Typed application configuration for S.E.A.N.

Settings are loaded from environment variables (prefixed with ``SEAN_``)
and an optional ``.env`` file in the project root.
"""

from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from config.paths import get_app_dir, get_default_data_dir, get_env_file_path, is_frozen


class Settings(BaseSettings):
    """Runtime configuration validated at startup."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_prefix="SEAN_",
        extra="ignore",
    )

    app_name: str = "S.E.A.N."
    environment: Literal["development", "test", "production"] = "development"

    # Active LLM backend
    llm_provider: Literal["gemini", "ollama", "groq"] = "gemini"

    # Free-tier cloud providers
    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-001"

    groq_api_key: SecretStr | None = None
    groq_model: str = "llama-3.1-8b-instant"

    # Local or LAN-hosted Ollama server
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:1.5b"
    ollama_embedding_model: str = "nomic-embed-text"

    # Local persistence and diagnostics
    data_dir: Path = Field(default_factory=get_default_data_dir)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # Voice Output (Phase 7)
    tts_provider: Literal["browser", "piper", "remote"] = "browser"
    piper_model_path: Path | None = None
    remote_tts_url: str = ""

    @field_validator("gemini_api_key", "groq_api_key", "piper_model_path", mode="before")
    @classmethod
    def _empty_string_to_none(cls, value: object) -> object:
        """Treat blank `.env` values like `SEAN_GEMINI_API_KEY=` as unset."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("data_dir", mode="before")
    @classmethod
    def _resolve_data_dir(cls, value: object) -> Path:
        """Normalize empty or relative `SEAN_DATA_DIR` cleanly for dev and frozen EXE."""
        if value is None or (isinstance(value, str) and not value.strip()):
            return get_default_data_dir()
        path = Path(value) if not isinstance(value, Path) else value
        if is_frozen() and not path.is_absolute():
            return get_app_dir() / path
        return path

    def ensure_data_dir(self) -> Path:
        """Create the local data directory if it does not exist yet."""
        self.data_dir.mkdir(parents=True, exist_ok=True)
        return self.data_dir

    def check_provider_readiness(self) -> tuple[bool, str]:
        """Verify whether the configured LLM provider has what it needs to start."""
        if self.llm_provider == "gemini":
            if self.gemini_api_key is None:
                return (
                    False,
                    "SEAN_GEMINI_API_KEY is not set. Add a free Gemini API key to `.env` "
                    "or switch SEAN_LLM_PROVIDER to `ollama` or `groq`.",
                )
            return True, f"Gemini provider configured (model={self.gemini_model})."

        if self.llm_provider == "groq":
            if self.groq_api_key is None:
                return (
                    False,
                    "SEAN_GROQ_API_KEY is not set. Add a free Groq API key to `.env` "
                    "or switch SEAN_LLM_PROVIDER to `gemini` or `ollama`.",
                )
            return True, f"Groq provider configured (model={self.groq_model})."

        if not self.ollama_base_url.strip():
            return False, "SEAN_OLLAMA_BASE_URL cannot be empty when using Ollama."
        return (
            True,
            f"Ollama provider configured (url={self.ollama_base_url}, model={self.ollama_model}).",
        )


def get_settings() -> Settings:
    """Create a validated Settings instance from the resolved `.env` file."""
    env_path = get_env_file_path()
    return Settings(_env_file=env_path if env_path.is_file() else None)
