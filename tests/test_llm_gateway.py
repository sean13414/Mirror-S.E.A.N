"""Unit tests for the pluggable LLM gateway (factory, Ollama, Gemini)."""

import asyncio
import base64
import json
from types import SimpleNamespace

import httpx
import pytest

from config.settings import Settings
from sean_core.llm import (
    AttachmentPayload,
    ChatMessage,
    GeminiProvider,
    LLMProviderError,
    OllamaProvider,
    create_llm_provider,
)


def test_factory_rejects_missing_gemini_key() -> None:
    settings = Settings(_env_file=None, llm_provider="gemini", gemini_api_key=None)
    with pytest.raises(LLMProviderError, match="SEAN_GEMINI_API_KEY"):
        create_llm_provider(settings)


def test_factory_builds_gemini_and_ollama_providers() -> None:
    gemini_settings = Settings(
        _env_file=None,
        llm_provider="gemini",
        gemini_api_key="fake-key",
        gemini_model="gemini-3.5-flash-lite",
    )
    gemini = create_llm_provider(gemini_settings)
    assert gemini.provider_name == "gemini"
    assert gemini.model_name == "gemini-3.5-flash-lite"

    ollama_settings = Settings(
        _env_file=None,
        llm_provider="ollama",
        ollama_base_url="http://localhost:11434",
        ollama_model="qwen2.5:1.5b",
    )
    ollama = create_llm_provider(ollama_settings)
    assert ollama.provider_name == "ollama"
    assert ollama.model_name == "qwen2.5:1.5b"


def test_factory_reports_unimplemented_groq() -> None:
    settings = Settings(_env_file=None, llm_provider="groq")
    with pytest.raises(LLMProviderError, match="not implemented yet"):
        create_llm_provider(settings)


def test_ollama_generate_and_stream_with_mock_transport() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode())
        if body["stream"]:
            ndjson = (
                json.dumps({"message": {"content": "Hello "}}) + "\n"
                + json.dumps({"message": {"content": "world!"}}) + "\n"
            )
            return httpx.Response(200, text=ndjson)
        return httpx.Response(
            200,
            json={
                "message": {"content": "Mocked Ollama reply"},
                "prompt_eval_count": 10,
                "eval_count": 5,
            },
        )

    transport = httpx.MockTransport(handler)
    provider = OllamaProvider(model="qwen2.5:1.5b", transport=transport)
    msgs = [ChatMessage(role="user", content="Hi")]

    response = asyncio.run(provider.generate(msgs, system_prompt="Be concise."))
    assert response.text == "Mocked Ollama reply"
    assert response.usage == {"input_tokens": 10, "output_tokens": 5}

    async def collect_stream() -> str:
        chunks = [chunk async for chunk in provider.stream(msgs)]
        return "".join(chunks)

    assert asyncio.run(collect_stream()) == "Hello world!"


def test_gemini_generate_and_stream_with_fake_client() -> None:
    captured_calls: list[dict[str, object]] = []

    class FakeAsyncModels:
        async def generate_content(self, **kwargs: object) -> object:
            captured_calls.append(kwargs)
            return SimpleNamespace(
                text="Gemini says hi",
                usage_metadata=SimpleNamespace(prompt_token_count=12, candidates_token_count=4),
            )

        async def generate_content_stream(self, **kwargs: object) -> object:
            captured_calls.append(kwargs)

            async def _iter():
                yield SimpleNamespace(text="Part 1 ")
                yield SimpleNamespace(text="Part 2")

            return _iter()

    fake_client = SimpleNamespace(aio=SimpleNamespace(models=FakeAsyncModels()))
    provider = GeminiProvider(api_key="ignored", model="gemini-3.5-flash-lite", client=fake_client)
    msgs = [
        ChatMessage(role="system", content="Extra context"),
        ChatMessage(role="user", content="Hello"),
        ChatMessage(role="assistant", content="Hi there"),
        ChatMessage(role="user", content="Explain modularity"),
    ]

    result = asyncio.run(provider.generate(msgs, system_prompt="Base prompt"))
    assert result.text == "Gemini says hi"
    assert result.provider == "gemini"
    assert result.usage == {"input_tokens": 12, "output_tokens": 4}
    assert captured_calls[0]["model"] == "gemini-3.5-flash-lite"

    async def collect_stream() -> str:
        return "".join([chunk async for chunk in provider.stream(msgs)])

    assert asyncio.run(collect_stream()) == "Part 1 Part 2"

    raw_png = b"\x89PNG\r\n\x1a\n\x00\x00"
    img_msgs = [
        ChatMessage(
            role="user",
            content="What is in this screenshot?",
            attachments=[
                AttachmentPayload(
                    name="shot.png",
                    mime_type="image/png",
                    data_base64=base64.b64encode(raw_png).decode("ascii"),
                )
            ],
        )
    ]
    contents, _ = provider._prepare_request(img_msgs, system_prompt=None, temperature=0.5)
    assert len(contents[0].parts) == 2
    assert contents[0].parts[1].inline_data.mime_type == "image/png"
    assert contents[0].parts[1].inline_data.data == raw_png
