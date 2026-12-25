"""Terminal chat interface sharing S.E.A.N.'s persistent SQLite memory."""

import asyncio
from pathlib import Path

from config.settings import get_settings
from sean_core.llm import LLMProviderError, create_llm_provider
from sean_core.memory import MemoryRetriever, MemoryStore, create_embedding_provider
from sean_core.orchestrator import SeanOrchestrator
from sean_core.tools import create_default_registry


async def _run_cli() -> None:
    settings = get_settings()
    try:
        provider = create_llm_provider(settings)
    except LLMProviderError as exc:
        print(f"Configuration error: {exc}")
        return

    settings.ensure_data_dir()
    store = MemoryStore(settings.data_dir / "sean.db")
    retriever = MemoryRetriever(store, embedder=create_embedding_provider(settings))
    tools = create_default_registry(Path(__file__).resolve().parents[1])
    orchestrator = SeanOrchestrator(
        provider,
        memory_store=store,
        retriever=retriever,
        tools=tools,
    )

    conversation_id: str | None = None
    print(f"S.E.A.N. CLI ready ({orchestrator.provider_name}: {orchestrator.model_name})")
    print("Type 'exit' or 'quit' to stop.\n")

    while True:
        user_text = input("You> ").strip()
        if not user_text:
            continue
        if user_text.lower() in {"exit", "quit"}:
            break

        print("SEAN> ", end="", flush=True)
        conv_holder: list[str] = []
        try:
            async for delta in orchestrator.stream_reply(
                user_text,
                conversation_id=conversation_id,
                conversation_out=conv_holder,
            ):
                print(delta, end="", flush=True)
            print("\n")
        except LLMProviderError as exc:
            print(f"\n[Error] {exc}\n")
            continue

        if conv_holder:
            conversation_id = conv_holder[0]


def main() -> None:
    asyncio.run(_run_cli())


if __name__ == "__main__":
    main()
