"""Local or LAN-hosted Ollama adapter built on `httpx`."""

import json
from collections.abc import AsyncIterator

import httpx

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError, LLMResponse


class OllamaProvider(LLMProvider):
    """Talks to an Ollama HTTP server (`/api/chat`) without extra heavy SDKs."""

    def __init__(
        self,
        *,
        base_url: str = "http://localhost:11434",
        model: str = "qwen2.5:1.5b",
        timeout_seconds: float = 60.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        cleaned_url = base_url.strip().rstrip("/")
        if not cleaned_url:
            raise LLMProviderError("Ollama base_url cannot be empty.")
        self._base_url = cleaned_url
        self._model = model
        self._timeout = timeout_seconds
        self._transport = transport

    @property
    def provider_name(self) -> str:
        return "ollama"

    @property
    def model_name(self) -> str:
        return self._model

    def _build_payload(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None,
        temperature: float,
        stream: bool,
    ) -> dict[str, object]:
        payload_messages: list[dict[str, str]] = []
        if system_prompt:
            payload_messages.append({"role": "system", "content": system_prompt})
        for msg in messages:
            text_content = msg.content
            if msg.attachments:
                att_names = ", ".join(att.name for att in msg.attachments)
                text_content = (
                    f"{text_content}\n"
                    f"[Note: non-text attachment(s) omitted in text-only Ollama mode: {att_names}]"
                )
            payload_messages.append({"role": msg.role, "content": text_content})
        return {
            "model": self._model,
            "messages": payload_messages,
            "stream": stream,
            "options": {"temperature": temperature},
        }

    def _create_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self._base_url,
            timeout=self._timeout,
            transport=self._transport,
        )

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        payload = self._build_payload(
            messages, system_prompt=system_prompt, temperature=temperature, stream=False
        )
        try:
            async with self._create_client() as client:
                response = await client.post("/api/chat", json=payload)
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"Failed to reach Ollama at {self._base_url}: {exc}"
            ) from exc

        data = response.json()
        content = data.get("message", {}).get("content", "")
        if not content:
            raise LLMProviderError("Ollama returned an empty response.")

        usage: dict[str, int] = {}
        if "prompt_eval_count" in data:
            usage["input_tokens"] = int(data["prompt_eval_count"])
        if "eval_count" in data:
            usage["output_tokens"] = int(data["eval_count"])

        return LLMResponse(
            text=content,
            model=self._model,
            provider=self.provider_name,
            usage=usage or None,
        )

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        payload = self._build_payload(
            messages, system_prompt=system_prompt, temperature=temperature, stream=True
        )
        try:
            async with self._create_client() as client:
                async with client.stream("POST", "/api/chat", json=payload) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        chunk = json.loads(line)
                        delta = chunk.get("message", {}).get("content", "")
                        if delta:
                            yield delta
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"Failed while streaming from Ollama at {self._base_url}: {exc}"
            ) from exc
