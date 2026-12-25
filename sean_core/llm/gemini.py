"""Google Gemini adapter built on the official `google-genai` SDK."""

import base64
from collections.abc import AsyncIterator
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError, LLMResponse


class GeminiProvider(LLMProvider):
    """Calls Google Gemini models via the free-tier-compatible `google-genai` SDK."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-3.5-flash-lite",
        client: Any | None = None,
    ) -> None:
        cleaned_key = api_key.strip()
        if not cleaned_key and client is None:
            raise LLMProviderError("Gemini API key cannot be empty.")
        self._model = model
        self._client = client if client is not None else genai.Client(api_key=cleaned_key)

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def model_name(self) -> str:
        return self._model

    def _prepare_request(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None,
        temperature: float,
    ) -> tuple[list[types.Content], types.GenerateContentConfig]:
        """Convert normalized ChatMessages into Gemini Content + Config objects."""
        system_parts: list[str] = []
        if system_prompt:
            system_parts.append(system_prompt.strip())

        contents: list[types.Content] = []
        for msg in messages:
            if msg.role == "system":
                system_parts.append(msg.content)
                continue
            gemini_role = "model" if msg.role == "assistant" else "user"
            parts: list[types.Part] = [types.Part.from_text(text=msg.content)]
            for att in msg.attachments:
                try:
                    raw_bytes = base64.b64decode(att.data_base64, validate=True)
                except Exception as exc:
                    raise LLMProviderError(
                        f"Invalid attachment encoding for '{att.name}': {exc}"
                    ) from exc
                parts.append(types.Part.from_bytes(data=raw_bytes, mime_type=att.mime_type))
            contents.append(types.Content(role=gemini_role, parts=parts))

        if not contents:
            raise LLMProviderError("At least one user or assistant message is required.")

        merged_system = "\n\n".join(part for part in system_parts if part) or None
        config = types.GenerateContentConfig(
            system_instruction=merged_system,
            temperature=temperature,
        )
        return contents, config

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        contents, config = self._prepare_request(
            messages, system_prompt=system_prompt, temperature=temperature
        )
        try:
            response = await self._client.aio.models.generate_content(
                model=self._model,
                contents=contents,
                config=config,
            )
        except genai_errors.APIError as exc:
            raise LLMProviderError(f"Gemini API error ({exc.code}): {exc.message}") from exc
        except Exception as exc:
            raise LLMProviderError(f"Gemini request failed: {exc}") from exc

        text = getattr(response, "text", None) or ""
        if not text:
            raise LLMProviderError("Gemini returned an empty response.")

        usage: dict[str, int] = {}
        meta = getattr(response, "usage_metadata", None)
        if meta is not None:
            if getattr(meta, "prompt_token_count", None) is not None:
                usage["input_tokens"] = int(meta.prompt_token_count)
            if getattr(meta, "candidates_token_count", None) is not None:
                usage["output_tokens"] = int(meta.candidates_token_count)

        return LLMResponse(
            text=text,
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
        contents, config = self._prepare_request(
            messages, system_prompt=system_prompt, temperature=temperature
        )
        try:
            response_stream = await self._client.aio.models.generate_content_stream(
                model=self._model,
                contents=contents,
                config=config,
            )
            async for chunk in response_stream:
                delta = getattr(chunk, "text", None)
                if delta:
                    yield delta
        except genai_errors.APIError as exc:
            raise LLMProviderError(f"Gemini streaming error ({exc.code}): {exc.message}") from exc
        except Exception as exc:
            raise LLMProviderError(f"Gemini stream failed: {exc}") from exc
