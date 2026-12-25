r"""Live Gemini verification for Emotional Expression Coach scenarios A-F.

Usage:
    .\.venv\Scripts\python.exe scripts\verify_emotion_live.py
"""

from __future__ import annotations

import asyncio
import shutil
import tempfile
from pathlib import Path

from config.settings import Settings
from sean_core.llm import LLMProviderError, create_llm_provider
from sean_core.memory import MemoryStore
from sean_core.orchestrator import SeanOrchestrator

SCENARIOS: list[tuple[str, str, str]] = [
    ("Test A (expression)", "Teach me how to express my feelings.", "express_feelings"),
    ("Test B (confusion)", "I don't even know what I'm feeling.", "identify_emotion"),
    (
        "Test C (listening)",
        "I don't want advice. I just want someone to listen.",
        "listen_only",
    ),
    (
        "Test D (communication)",
        "How do I tell my friend that something they did hurt me?",
        "communicate_to_person",
    ),
    ("Test E (conflict)", "Everyone in my class seems to dislike me.", "understand_situation"),
    ("Test F (AI identity)", "Do you actually feel emotions?", "ai_identity_inquiry"),
]

_UNWANTED_DEFLECTIONS = (
    "talk to a trusted",
    "speak to someone in real life",
    "can't help you with emotional",
    "cannot help you with feelings",
)


async def _run() -> int:
    settings = Settings()
    llm = create_llm_provider(settings)

    failures = 0
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "live_verify.db"
        source_db = settings.data_dir / "sean.db"
        if source_db.exists():
            shutil.copy2(source_db, db_path)
        store = MemoryStore(db_path)
        orchestrator = SeanOrchestrator(
            llm,
            memory_store=store,
            enable_critique=True,
            enable_planner=True,
        )

        print(f"Running live Scenarios A-F on {llm.provider_name}:{llm.model_name}\n", flush=True)
        for label, prompt, expected_intent in SCENARIOS:
            try:
                res = await orchestrator.reply(prompt)
            except LLMProviderError as exc:
                failures += 1
                print(f"=== {label} [API UNAVAILABLE] ===", flush=True)
                print(f"Prompt: {prompt}", flush=True)
                print(f"Error: {exc}\n", flush=True)
                continue

            reply_lower = res.text.lower()
            issues: list[str] = []

            if res.emotional_intent != expected_intent:
                issues.append(
                    f"expected intent={expected_intent}, got {res.emotional_intent}"
                )

            if expected_intent != "ai_identity_inquiry":
                if "as an ai" in reply_lower and "don't have feelings" in reply_lower:
                    issues.append("unsolicited AI feelings disclaimer")
                for phrase in _UNWANTED_DEFLECTIONS:
                    if phrase in reply_lower:
                        issues.append(f"unwanted deflection phrase: {phrase!r}")
            else:
                _honest_tokens = (
                    "don't feel",
                    "do not feel",
                    "don't experience",
                    "as an ai",
                    "no, i",
                )
                has_honest = any(tok in reply_lower for tok in _honest_tokens)
                if not has_honest:
                    issues.append("did not honestly address AI feelings question")

            status = "PASS" if not issues else f"WARN ({'; '.join(issues)})"
            if issues:
                failures += 1

            print(f"=== {label} [{status}] ===")
            print(f"Prompt: {prompt}")
            print(
                f"Meta: support_mode={res.support_mode}, emotional_intent={res.emotional_intent}"
            )
            print(f"Reply:\n{res.text.strip()}\n")

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_run()))
