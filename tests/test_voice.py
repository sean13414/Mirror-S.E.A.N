"""Unit and API tests for Phase 7 & 7B Voice Output and custom Piper TTS."""

import asyncio
import wave
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.voice import (
    PiperTTSProvider,
    RemoteHTTPTTSProvider,
    TTSError,
    clean_text_for_speech,
    create_tts_provider,
    init_voice_dataset,
    list_available_piper_models,
    prepare_speech_payload,
    split_into_sentences,
)


class _FakePiperVoice:
    def synthesize_wav(self, text: str, wav_file: wave.Wave_write) -> None:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(22050)
        wav_file.writeframes(b"\x00\x00" * max(10, len(text)))


def test_clean_text_for_speech_strips_markdown_code_and_urls() -> None:
    raw = (
        "### The Concept\n"
        "A dictionary stores **key-value pairs**.\n"
        "* **Keys** use `hash()`.\n"
        "Check [Python Docs](https://docs.python.org/3/) or https://example.com/guide.\n"
        "```python\nd = {'a': 1}\n```"
    )
    cleaned = clean_text_for_speech(raw)

    assert "#" not in cleaned
    assert "**" not in cleaned
    assert "`" not in cleaned
    assert "https://" not in cleaned
    assert "The Concept" in cleaned
    assert "dictionary stores key-value pairs." in cleaned
    assert "Python Docs" in cleaned
    assert "the shared link" in cleaned
    assert "code example shown on screen." in cleaned


def test_split_into_sentences_and_prepare_payload() -> None:
    payload = prepare_speech_payload(
        "First sentence! Second question? Third statement."
    )
    assert payload.sentences == [
        "First sentence!",
        "Second question?",
        "Third statement.",
    ]
    assert split_into_sentences("   ") == []


def test_piper_provider_and_remote_provider(tmp_path: Path) -> None:
    # Missing model raises actionable TTSError
    missing = PiperTTSProvider(tmp_path / "missing.onnx")
    with pytest.raises(TTSError, match="Piper model not found"):
        asyncio.run(missing.synthesize_wav("Hello"))

    # Injected voice loader produces valid RIFF WAV bytes
    piper = PiperTTSProvider(
        tmp_path / "my_voice.onnx",
        voice_loader=lambda _: _FakePiperVoice(),
    )
    wav_bytes = asyncio.run(piper.synthesize_wav("Hello Sean"))
    assert wav_bytes.startswith(b"RIFF")
    assert b"WAVE" in wav_bytes[:16]

    # Remote HTTP TTS adapter
    transport = httpx.MockTransport(
        lambda req: httpx.Response(200, content=b"RIFF\x00\x00\x00\x00WAVE")
    )
    remote = RemoteHTTPTTSProvider("http://localhost:9000", transport=transport)
    assert asyncio.run(remote.synthesize_wav("Test")).startswith(b"RIFF")

    # Settings factory defaults to None in browser mode
    assert create_tts_provider(Settings(_env_file=None, tts_provider="browser")) is None


def test_dataset_helper_and_voice_api_endpoints(tmp_path: Path) -> None:
    voices_dir = tmp_path / "voices"
    voices_dir.mkdir()
    (voices_dir / "my_voice.onnx").write_bytes(b"onnx")
    assert list_available_piper_models(voices_dir) == ["my_voice.onnx"]

    settings = Settings(
        _env_file=None,
        gemini_api_key=None,
        data_dir=tmp_path,
        tts_provider="browser",
    )
    fake_tts = PiperTTSProvider(
        voices_dir / "my_voice.onnx",
        voice_loader=lambda _: _FakePiperVoice(),
    )
    client = TestClient(create_app(settings=settings, tts_provider=fake_tts))

    prep = client.post(
        "/api/voice/prepare",
        json={"text": "### Hello\n**S.E.A.N.** is ready! Let's build."},
    )
    assert prep.status_code == 200
    assert prep.json()["sentences"] == ["Hello", "Sean is ready!", "Let's build."]

    status = client.get("/api/voice/status")
    assert status.status_code == 200
    assert status.json()["ready"] is True
    assert status.json()["available_models"] == ["my_voice.onnx"]

    speak = client.post("/api/voice/speak", json={"text": "### Hello **S.E.A.N.**!"})
    assert speak.status_code == 200
    assert speak.headers["content-type"] == "audio/wav"
    assert speak.content.startswith(b"RIFF")

    ds = client.post("/api/voice/dataset/init")
    assert ds.status_code == 200
    metadata = Path(ds.json()["metadata_path"])
    assert metadata.exists()
    assert "utt_001.wav|" in metadata.read_text(encoding="utf-8")

    # Direct call check for custom prompts
    custom_meta = init_voice_dataset(tmp_path / "custom_ds", prompts=["Line one."])
    assert custom_meta.read_text(encoding="utf-8").strip() == "utt_001.wav|Line one."
