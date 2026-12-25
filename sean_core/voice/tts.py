"""Pluggable Text-to-Speech providers for custom local (Piper) or remote voices."""

import asyncio
import io
import wave
from abc import ABC, abstractmethod
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
from piper_tts.voice import PiperVoice

from config.settings import Settings


class TTSError(RuntimeError):
    """Raised when a TTS provider is misconfigured or fails to synthesize audio."""


class TTSProvider(ABC):
    """Contract for server-side TTS backends returning WAV audio bytes."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Short identifier for this TTS backend."""

    @abstractmethod
    async def synthesize_wav(self, text: str) -> bytes:
        """Synthesize spoken audio for `text` and return WAV file bytes."""


class PiperTTSProvider(TTSProvider):
    """Lightweight offline neural TTS using a Piper `.onnx` voice (~80-120 MB RAM)."""

    def __init__(
        self,
        model_path: Path,
        *,
        voice_loader: Callable[[Path], Any] | None = None,
    ) -> None:
        self._model_path = Path(model_path)
        self._voice_loader = voice_loader
        self._voice: Any | None = None

    @property
    def provider_name(self) -> str:
        return "piper"

    @property
    def model_path(self) -> Path:
        return self._model_path

    def _ensure_loaded(self) -> Any:
        if self._voice is not None:
            return self._voice
        if self._voice_loader is not None:
            self._voice = self._voice_loader(self._model_path)
            return self._voice

        if not self._model_path.exists() or not self._model_path.is_file():
            raise TTSError(
                f"Piper model not found at '{self._model_path}'. "
                "Place your `.onnx` and `.onnx.json` files inside `data/voices/`."
            )
        config_path = Path(f"{self._model_path}.json")
        if not config_path.exists():
            raise TTSError(
                f"Missing Piper config file '{config_path}' alongside '{self._model_path}'."
            )
        try:
            self._voice = PiperVoice.load(self._model_path, use_cuda=False)
        except Exception as exc:
            raise TTSError(f"Failed to load Piper voice '{self._model_path}': {exc}") from exc
        return self._voice

    def _synthesize_sync(self, text: str) -> bytes:
        voice = self._ensure_loaded()
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav_file:
            voice.synthesize_wav(text, wav_file)
        return buf.getvalue()

    async def synthesize_wav(self, text: str) -> bytes:
        cleaned = text.strip()
        if not cleaned:
            raise TTSError("Cannot synthesize empty text.")
        return await asyncio.to_thread(self._synthesize_sync, cleaned)


class RemoteHTTPTTSProvider(TTSProvider):
    """Calls an external HTTP TTS service (e.g., Colab GPU or desktop worker)."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        cleaned = base_url.strip().rstrip("/")
        if not cleaned:
            raise TTSError("Remote TTS URL cannot be empty.")
        self._base_url = cleaned
        self._timeout = timeout_seconds
        self._transport = transport

    @property
    def provider_name(self) -> str:
        return "remote"

    async def synthesize_wav(self, text: str) -> bytes:
        cleaned = text.strip()
        if not cleaned:
            raise TTSError("Cannot synthesize empty text.")
        try:
            async with httpx.AsyncClient(
                base_url=self._base_url,
                timeout=self._timeout,
                transport=self._transport,
            ) as client:
                response = await client.post("/tts", json={"text": cleaned})
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise TTSError(f"Remote TTS request failed: {exc}") from exc

        if not response.content:
            raise TTSError("Remote TTS server returned empty audio.")
        return response.content


def list_available_piper_models(voices_dir: Path) -> list[str]:
    """List `.onnx` voice filenames found inside `data/voices/`."""
    if not voices_dir.exists() or not voices_dir.is_dir():
        return []
    return sorted(p.name for p in voices_dir.glob("*.onnx") if p.is_file())


def create_tts_provider(settings: Settings) -> TTSProvider | None:
    """Create the configured server-side TTSProvider, or None for browser TTS."""
    if settings.tts_provider == "browser":
        return None
    if settings.tts_provider == "piper":
        if settings.piper_model_path is None:
            raise TTSError(
                "SEAN_PIPER_MODEL_PATH is not set. Add your `.onnx` model path in `.env`."
            )
        return PiperTTSProvider(settings.piper_model_path)
    if settings.tts_provider == "remote":
        if not settings.remote_tts_url.strip():
            raise TTSError("SEAN_REMOTE_TTS_URL cannot be empty when SEAN_TTS_PROVIDER=remote.")
        return RemoteHTTPTTSProvider(settings.remote_tts_url)
    raise TTSError(f"Unsupported TTS provider: '{settings.tts_provider}'.")
