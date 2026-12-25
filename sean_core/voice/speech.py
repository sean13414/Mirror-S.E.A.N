"""Speech text preparation utilities for S.E.A.N.'s Phase 7 Voice Output."""

import re

from pydantic import BaseModel, Field

_FENCED_CODE_RE = re.compile(r"```[\w-]*\n?.*?```", re.DOTALL)
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\((https?://[^\s)]+)\)")
_BARE_URL_RE = re.compile(r"https?://\S+")
_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+", re.MULTILINE)
_LIST_MARKER_RE = re.compile(r"^\s*(?:[-*•]|\d+\.)\s+", re.MULTILINE)
_INLINE_CODE_RE = re.compile(r"`([^`]+)`")
_BOLD_ITALIC_RE = re.compile(r"\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*]+)\*")
_WHITESPACE_RE = re.compile(r"[ \t]+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<!\.[A-Za-z]\.)(?<=[.!?])\s+|\n+")


class SpeechPayload(BaseModel):
    """Cleaned speech text and sentence chunks ready for TTS playback."""

    speech_text: str
    sentences: list[str] = Field(default_factory=list)


def clean_text_for_speech(text: str, *, skip_code_blocks: bool = True) -> str:
    """Strip Markdown symbols, code blocks, and raw URLs so TTS sounds natural."""
    cleaned = text.replace("\r\n", "\n").strip()
    if not cleaned:
        return ""

    if skip_code_blocks:
        cleaned = _FENCED_CODE_RE.sub(" code example shown on screen. ", cleaned)
    else:
        cleaned = cleaned.replace("```", " ")

    cleaned = _MD_LINK_RE.sub(r"\1", cleaned)
    cleaned = _BARE_URL_RE.sub("the shared link", cleaned)
    cleaned = _HEADING_RE.sub("", cleaned)
    cleaned = _LIST_MARKER_RE.sub("", cleaned)
    cleaned = _INLINE_CODE_RE.sub(r"\1", cleaned)
    cleaned = _BOLD_ITALIC_RE.sub(
        lambda m: m.group(1) or m.group(2) or m.group(3) or "",
        cleaned,
    )
    cleaned = _WHITESPACE_RE.sub(" ", cleaned)
    cleaned = re.sub(r"\bS\.E\.A\.N\.?", "Sean", cleaned)
    cleaned = re.sub(r"\n{2,}", "\n", cleaned)
    return cleaned.strip()


def split_into_sentences(text: str) -> list[str]:
    """Split cleaned text into speakable sentence chunks."""
    if not text.strip():
        return []
    parts = [part.strip() for part in _SENTENCE_SPLIT_RE.split(text) if part.strip()]
    return parts


def prepare_speech_payload(text: str, *, skip_code_blocks: bool = True) -> SpeechPayload:
    """Normalize Markdown text and split it into TTS-ready sentences."""
    speech_text = clean_text_for_speech(text, skip_code_blocks=skip_code_blocks)
    sentences = split_into_sentences(speech_text)
    return SpeechPayload(speech_text=speech_text, sentences=sentences)
