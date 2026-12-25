"""Tests for Phase 0 application configuration."""

from pathlib import Path

import pytest

from config.settings import Settings


def test_defaults_load_without_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Default settings should initialize cleanly with safe defaults."""
    for var in (
        "SEAN_ENVIRONMENT",
        "SEAN_LLM_PROVIDER",
        "SEAN_GEMINI_API_KEY",
        "SEAN_GROQ_API_KEY",
        "SEAN_OLLAMA_BASE_URL",
    ):
        monkeypatch.delenv(var, raising=False)

    settings = Settings(_env_file=None)

    assert settings.app_name == "S.E.A.N."
    assert settings.environment == "development"
    assert settings.llm_provider == "gemini"
    assert settings.gemini_api_key is None
    assert settings.data_dir == Path("data")


def test_blank_api_key_is_treated_as_none(monkeypatch: pytest.MonkeyPatch) -> None:
    """A blank `SEAN_GEMINI_API_KEY=` entry should normalize to None."""
    monkeypatch.setenv("SEAN_GEMINI_API_KEY", "   ")

    settings = Settings(_env_file=None)

    assert settings.gemini_api_key is None
    ready, message = settings.check_provider_readiness()
    assert ready is False
    assert "SEAN_GEMINI_API_KEY" in message


def test_secret_str_masks_api_key_in_repr(monkeypatch: pytest.MonkeyPatch) -> None:
    """API keys must never appear in plain text when printing Settings."""
    monkeypatch.setenv("SEAN_GEMINI_API_KEY", "super-secret-test-key")

    settings = Settings(_env_file=None)

    assert settings.gemini_api_key is not None
    assert "super-secret-test-key" not in repr(settings)
    assert settings.gemini_api_key.get_secret_value() == "super-secret-test-key"
    ready, _ = settings.check_provider_readiness()
    assert ready is True


def test_ollama_provider_readiness(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ollama requires a base URL and does not require a cloud API key."""
    monkeypatch.setenv("SEAN_LLM_PROVIDER", "ollama")
    monkeypatch.setenv("SEAN_OLLAMA_BASE_URL", "http://192.168.1.50:11434")

    settings = Settings(_env_file=None)

    ready, message = settings.check_provider_readiness()
    assert ready is True
    assert "192.168.1.50:11434" in message


def test_ensure_data_dir_creates_directory(tmp_path: Path) -> None:
    """`ensure_data_dir` should create missing nested directories cleanly."""
    target = tmp_path / "nested" / "sean_data"
    settings = Settings(_env_file=None, data_dir=target)

    created = settings.ensure_data_dir()

    assert created == target
    assert target.is_dir()
