"""FastAPI web server exposing S.E.A.N., persistent conversations, and memory APIs."""

import asyncio
import base64
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from config.paths import get_app_dir, get_static_dir, is_frozen
from config.settings import Settings, get_settings
from sean_core.avatar import AvatarAppearance, default_sean_avatar_config
from sean_core.evolution import FeedbackOutcome, ReflectionEngine
from sean_core.llm import (
    AttachmentPayload,
    ChatMessage,
    LLMProvider,
    LLMProviderError,
    create_llm_provider,
)
from sean_core.memory import (
    BehavioralRule,
    ConfidenceLevel,
    ContextBoundary,
    ConversationRecord,
    FeedbackEvent,
    FeedbackRating,
    MemoryItem,
    MemoryRetriever,
    MemoryStore,
    MusicGoalItem,
    ProfileDomain,
    ProfileTrait,
    ProjectItem,
    ProjectStatus,
    RetrievedMemory,
    RuleScope,
    RuleStatus,
    StoredMessage,
    TaskItem,
    TraitSource,
    create_embedding_provider,
)
from sean_core.music import (
    INSTRUMENT_OVERVIEW,
    AudioAttemptSummary,
    AudioEvaluationResult,
    CombinedAttemptFeedback,
    CombinedAttemptRequest,
    InstrumentKind,
    MusicTeachResponse,
    SkillLevel,
    VisualAttemptSummary,
    VisualEvaluationResult,
    evaluate_audio_attempt,
    evaluate_combined_attempt,
    evaluate_visual_attempt,
    generate_teaching_line,
    get_lesson,
    list_lessons,
)
from sean_core.orchestrator import SeanOrchestrator
from sean_core.tools import ToolRegistry, create_default_registry
from sean_core.voice import (
    SpeechPayload,
    TTSError,
    TTSProvider,
    clean_text_for_speech,
    create_tts_provider,
    init_voice_dataset,
    list_available_piper_models,
    prepare_speech_payload,
)

STATIC_DIR = get_static_dir()
PROJECT_ROOT = get_app_dir()


class ChatRequest(BaseModel):
    """Payload accepted by `/api/chat` and `/api/chat/stream`."""

    message: str = Field(min_length=1)
    conversation_id: str | None = None
    history: list[ChatMessage] = Field(default_factory=list)
    attachments: list[AttachmentPayload] = Field(default_factory=list)


class ChatResponse(BaseModel):
    """Non-streaming response payload returned by `/api/chat`."""

    reply: str
    provider: str
    model: str
    conversation_id: str | None = None
    support_mode: str = "standard"
    emotional_intent: str = "none"
    critique_used: bool = False
    tools_used: list[str] = Field(default_factory=list)
    plan_used: bool = False
    avatar_actions: list[dict[str, Any]] = Field(default_factory=list)
    learned_items: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    """Startup and provider readiness status for the UI header."""

    status: str
    app: str
    provider: str
    model: str
    ready: bool
    detail: str


class ConversationDetailResponse(BaseModel):
    """Full conversation metadata and chronological messages."""

    conversation: ConversationRecord
    messages: list[StoredMessage]


class CreateMemoryRequest(BaseModel):
    """Payload for saving a long-term memory entry."""

    content: str = Field(min_length=1)
    category: str = "general"
    source: TraitSource = "user_provided"
    confidence: ConfidenceLevel = "explicitly_confirmed"


class UpdateMemoryRequest(BaseModel):
    """Payload for editing an existing memory entry."""

    content: str | None = None
    category: str | None = None


class UpsertTraitRequest(BaseModel):
    """Payload for adding or updating a structured profile trait."""

    domain: ProfileDomain
    key: str = Field(min_length=1)
    value: str = Field(min_length=1)
    confidence: ConfidenceLevel = "explicitly_confirmed"
    source: TraitSource = "user_provided"


class UpsertBoundaryRequest(BaseModel):
    """Payload for adding or updating an excluded context boundary."""

    name: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    active: bool = True


class SubmitFeedbackRequest(BaseModel):
    """Payload for submitting thumbs up/down feedback and optional correction."""

    user_prompt: str = Field(min_length=1)
    assistant_reply: str = Field(min_length=1)
    rating: FeedbackRating
    correction_note: str | None = None
    conversation_id: str | None = None


class UpdateRuleRequest(BaseModel):
    """Payload for editing or approving/disabling a learned behavioral rule."""

    rule_text: str | None = None
    scope: RuleScope | None = None
    status: RuleStatus | None = None


class PrepareSpeechRequest(BaseModel):
    """Payload for normalizing Markdown text into TTS-ready sentences."""

    text: str = Field(min_length=1)
    skip_code_blocks: bool = True


class VoiceStatusResponse(BaseModel):
    """Status of custom server-side or browser voice synthesis."""

    provider: str
    ready: bool
    detail: str
    available_models: list[str] = Field(default_factory=list)


class CreateProjectRequest(BaseModel):
    title: str = Field(min_length=1)
    description: str = ""
    status: ProjectStatus = "active"
    progress_pct: int = Field(default=0, ge=0, le=100)


class UpdateProjectRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    status: ProjectStatus | None = None
    progress_pct: int | None = Field(default=None, ge=0, le=100)


class CreateTaskRequest(BaseModel):
    title: str = Field(min_length=1)
    project_id: int | None = None
    due_date: str | None = None


class UpdateTaskRequest(BaseModel):
    title: str | None = None
    done: bool | None = None
    due_date: str | None = None


class AvatarUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    data_base64: str = Field(min_length=8, max_length=25_000_000)


class CreateMusicGoalRequest(BaseModel):
    instrument: InstrumentKind
    goal_text: str = Field(min_length=1)
    target_date: str | None = None


class UpdateMusicGoalRequest(BaseModel):
    goal_text: str | None = None
    done: bool | None = None


def _active_model_name(settings: Settings) -> str:
    if settings.llm_provider == "gemini":
        return settings.gemini_model
    if settings.llm_provider == "ollama":
        return settings.ollama_model
    return settings.groq_model


def create_app(
    *,
    settings: Settings | None = None,
    orchestrator: SeanOrchestrator | None = None,
    memory_store: MemoryStore | None = None,
    retriever: MemoryRetriever | None = None,
    tools: ToolRegistry | None = None,
    tts_provider: TTSProvider | None = None,
) -> FastAPI:
    """Build the FastAPI application with optional injected dependencies for tests."""
    resolved_settings = settings or get_settings()
    if memory_store is not None:
        store = memory_store
    else:
        resolved_settings.ensure_data_dir()
        store = MemoryStore(resolved_settings.data_dir / "sean.db")

    active_retriever = retriever or MemoryRetriever(
        store,
        embedder=create_embedding_provider(resolved_settings),
    )
    active_tools = (
        tools
        if tools is not None
        else create_default_registry(PROJECT_ROOT, memory_store=store)
    )
    reflector = ReflectionEngine(store)

    def resolve_tts() -> TTSProvider | None:
        if tts_provider is not None:
            return tts_provider
        return create_tts_provider(resolved_settings)

    app = FastAPI(title=resolved_settings.app_name, version="0.7.0")

    def resolve_reflection_llm() -> LLMProvider | None:
        if orchestrator is not None:
            return orchestrator._llm
        try:
            return create_llm_provider(resolved_settings)
        except LLMProviderError:
            return None

    def resolve_orchestrator() -> SeanOrchestrator:
        if orchestrator is not None:
            return orchestrator
        provider = create_llm_provider(resolved_settings)
        return SeanOrchestrator(
            provider,
            memory_store=store,
            retriever=active_retriever,
            tools=active_tools,
        )

    @app.get("/")
    async def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/avatar-overlay")
    async def avatar_overlay() -> FileResponse:
        return FileResponse(STATIC_DIR / "overlay.html")

    @app.get("/api/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        if orchestrator is not None:
            return HealthResponse(
                status="ok",
                app=resolved_settings.app_name,
                provider=orchestrator.provider_name,
                model=orchestrator.model_name,
                ready=True,
                detail="Injected orchestrator ready.",
            )
        ready, detail = resolved_settings.check_provider_readiness()
        return HealthResponse(
            status="ok",
            app=resolved_settings.app_name,
            provider=resolved_settings.llm_provider,
            model=_active_model_name(resolved_settings),
            ready=ready,
            detail=detail,
        )

    # ------------------------------------------------------------------
    # Chat
    # ------------------------------------------------------------------

    @app.post("/api/chat", response_model=ChatResponse)
    async def chat(request: ChatRequest) -> ChatResponse:
        try:
            active_orchestrator = resolve_orchestrator()
            result = await active_orchestrator.reply(
                request.message,
                history=request.history,
                conversation_id=request.conversation_id,
                attachments=request.attachments,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except LLMProviderError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        return ChatResponse(
            reply=result.text,
            provider=result.provider,
            model=result.model,
            conversation_id=result.conversation_id,
            support_mode=result.support_mode,
            emotional_intent=result.emotional_intent,
            critique_used=result.critique_used,
            tools_used=result.tools_used,
            plan_used=result.plan_used,
            avatar_actions=result.avatar_actions,
            learned_items=result.learned_items,
        )

    @app.post("/api/chat/stream")
    async def chat_stream(request: ChatRequest) -> StreamingResponse:
        if not request.message.strip():
            raise HTTPException(status_code=400, detail="Message cannot be empty.")

        try:
            active_orchestrator = resolve_orchestrator()
        except LLMProviderError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        async def event_stream() -> AsyncIterator[str]:
            queue: asyncio.Queue[dict[str, object] | None] = asyncio.Queue()
            conv_holder: list[str] = []
            meta_holder: dict[str, object] = {}

            async def _produce() -> None:
                sent_header = False
                try:
                    async for delta in active_orchestrator.stream_reply(
                        request.message,
                        history=request.history,
                        conversation_id=request.conversation_id,
                        attachments=request.attachments,
                        conversation_out=conv_holder,
                        meta_out=meta_holder,
                        on_plan_event=lambda ev: queue.put_nowait(
                            {"plan_event": ev.model_dump()}
                        ),
                    ):
                        if not sent_header:
                            header_payload: dict[str, object] = {}
                            if conv_holder:
                                header_payload["conversation_id"] = conv_holder[0]
                            if meta_holder:
                                header_payload["meta"] = meta_holder
                            if header_payload:
                                queue.put_nowait(header_payload)
                            sent_header = True
                        queue.put_nowait({"delta": delta})

                    if not sent_header and (conv_holder or meta_holder):
                        header_payload = {}
                        if conv_holder:
                            header_payload["conversation_id"] = conv_holder[0]
                        if meta_holder:
                            header_payload["meta"] = meta_holder
                        queue.put_nowait(header_payload)
                    elif meta_holder:
                        queue.put_nowait({"meta": meta_holder})
                    queue.put_nowait({"done": True})
                except (LLMProviderError, ValueError) as exc:
                    queue.put_nowait({"error": str(exc)})
                finally:
                    queue.put_nowait(None)

            producer = asyncio.create_task(_produce())
            try:
                while True:
                    item = await queue.get()
                    if item is None:
                        break
                    yield f"data: {json.dumps(item)}\n\n"
            finally:
                if not producer.done():
                    producer.cancel()
                await asyncio.gather(producer, return_exceptions=True)

        return StreamingResponse(event_stream(), media_type="text/event-stream")

    # ------------------------------------------------------------------
    # Conversations
    # ------------------------------------------------------------------

    @app.get("/api/conversations", response_model=list[ConversationRecord])
    async def list_conversations() -> list[ConversationRecord]:
        return store.list_conversations()

    @app.get(
        "/api/conversations/{conversation_id}",
        response_model=ConversationDetailResponse,
    )
    async def get_conversation(conversation_id: str) -> ConversationDetailResponse:
        conv = store.get_conversation(conversation_id)
        if conv is None:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        return ConversationDetailResponse(
            conversation=conv,
            messages=store.get_messages(conversation_id),
        )

    @app.delete("/api/conversations/{conversation_id}")
    async def delete_conversation(conversation_id: str) -> dict[str, bool]:
        deleted = store.delete_conversation(conversation_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Memories
    # ------------------------------------------------------------------

    @app.get("/api/memories", response_model=list[MemoryItem])
    async def list_memories() -> list[MemoryItem]:
        return store.list_memories()

    @app.get("/api/memories/search", response_model=list[RetrievedMemory])
    async def search_memories(q: str = Query(min_length=1)) -> list[RetrievedMemory]:
        return await active_retriever.recall(q, limit=10)

    @app.post("/api/memories", response_model=MemoryItem)
    async def create_memory(request: CreateMemoryRequest) -> MemoryItem:
        try:
            return await active_retriever.save_memory(
                request.content,
                category=request.category,
                source=request.source,
                confidence=request.confidence,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.patch("/api/memories/{memory_id}", response_model=MemoryItem)
    async def update_memory(memory_id: int, request: UpdateMemoryRequest) -> MemoryItem:
        try:
            updated = store.update_memory(
                memory_id,
                content=request.content,
                category=request.category,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Memory not found.")
        return updated

    @app.delete("/api/memories/{memory_id}")
    async def delete_memory(memory_id: int) -> dict[str, bool]:
        deleted = store.delete_memory(memory_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Memory not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Structured Profile & Context Boundaries
    # ------------------------------------------------------------------

    @app.get("/api/profile", response_model=list[ProfileTrait])
    async def get_profile(domain: ProfileDomain | None = None) -> list[ProfileTrait]:
        return store.get_profile(domain=domain)

    @app.put("/api/profile", response_model=ProfileTrait)
    async def upsert_profile_trait(request: UpsertTraitRequest) -> ProfileTrait:
        try:
            return store.upsert_trait(
                request.domain,
                request.key,
                request.value,
                confidence=request.confidence,
                source=request.source,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.delete("/api/profile/{domain}/{key}")
    async def delete_profile_trait(domain: ProfileDomain, key: str) -> dict[str, bool]:
        deleted = store.delete_trait(domain, key)
        if not deleted:
            raise HTTPException(status_code=404, detail="Profile trait not found.")
        return {"deleted": True}

    @app.get("/api/boundaries", response_model=list[ContextBoundary])
    async def list_boundaries(active_only: bool = True) -> list[ContextBoundary]:
        return store.list_boundaries(active_only=active_only)

    @app.put("/api/boundaries", response_model=ContextBoundary)
    async def upsert_boundary(request: UpsertBoundaryRequest) -> ContextBoundary:
        try:
            return store.set_boundary(
                request.name,
                request.reason,
                active=request.active,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.delete("/api/boundaries/{name}")
    async def delete_boundary(name: str) -> dict[str, bool]:
        deleted = store.delete_boundary(name)
        if not deleted:
            raise HTTPException(status_code=404, detail="Boundary not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Feedback & Behavioral Self-Evolution (Phase 6)
    # ------------------------------------------------------------------

    @app.post("/api/feedback", response_model=FeedbackOutcome)
    async def submit_feedback(request: SubmitFeedbackRequest) -> FeedbackOutcome:
        try:
            return await reflector.process_feedback(
                resolve_reflection_llm(),
                user_prompt=request.user_prompt,
                assistant_reply=request.assistant_reply,
                rating=request.rating,
                correction_note=request.correction_note,
                conversation_id=request.conversation_id,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/feedback", response_model=list[FeedbackEvent])
    async def list_feedback() -> list[FeedbackEvent]:
        return store.list_feedback()

    @app.get("/api/rules", response_model=list[BehavioralRule])
    async def list_rules(status: RuleStatus | None = None) -> list[BehavioralRule]:
        return store.list_behavioral_rules(status=status)

    @app.patch("/api/rules/{rule_id}", response_model=BehavioralRule)
    async def update_rule(rule_id: int, request: UpdateRuleRequest) -> BehavioralRule:
        try:
            updated = store.update_behavioral_rule(
                rule_id,
                rule_text=request.rule_text,
                scope=request.scope,
                status=request.status,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Rule not found.")
        return updated

    @app.delete("/api/rules/{rule_id}")
    async def delete_rule(rule_id: int) -> dict[str, bool]:
        deleted = store.delete_behavioral_rule(rule_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Rule not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # Voice Output Preparation (Phase 7)
    # ------------------------------------------------------------------

    @app.post("/api/voice/prepare", response_model=SpeechPayload)
    async def prepare_voice(request: PrepareSpeechRequest) -> SpeechPayload:
        return prepare_speech_payload(
            request.text,
            skip_code_blocks=request.skip_code_blocks,
        )

    @app.get("/api/voice/status", response_model=VoiceStatusResponse)
    async def voice_status() -> VoiceStatusResponse:
        voices_dir = resolved_settings.data_dir / "voices"
        available = list_available_piper_models(voices_dir)
        if tts_provider is not None:
            return VoiceStatusResponse(
                provider=tts_provider.provider_name,
                ready=True,
                detail=f"Custom {tts_provider.provider_name} voice provider active.",
                available_models=available,
            )
        if resolved_settings.tts_provider == "browser":
            return VoiceStatusResponse(
                provider="browser",
                ready=True,
                detail="Browser SpeechSynthesis active (0 MB Python RAM).",
                available_models=available,
            )
        if resolved_settings.tts_provider == "piper":
            model_path = resolved_settings.piper_model_path
            if model_path is None or not model_path.exists():
                return VoiceStatusResponse(
                    provider="piper",
                    ready=False,
                    detail=(
                        "Piper model missing; place `.onnx` + `.onnx.json` in data/voices/."
                    ),
                    available_models=available,
                )
            return VoiceStatusResponse(
                provider="piper",
                ready=True,
                detail=f"Piper custom voice ready ({model_path.name}).",
                available_models=available,
            )
        ready = bool(resolved_settings.remote_tts_url.strip())
        return VoiceStatusResponse(
            provider="remote",
            ready=ready,
            detail=(
                f"Remote TTS configured ({resolved_settings.remote_tts_url})."
                if ready
                else "SEAN_REMOTE_TTS_URL is not set."
            ),
            available_models=available,
        )

    @app.post("/api/voice/speak")
    async def speak_voice(request: PrepareSpeechRequest) -> Response:
        try:
            active_tts = resolve_tts()
        except TTSError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        if active_tts is None:
            raise HTTPException(
                status_code=503,
                detail="Browser voice mode is active; configure `piper` or `remote` for WAV audio.",
            )

        cleaned = clean_text_for_speech(
            request.text,
            skip_code_blocks=request.skip_code_blocks,
        )
        if not cleaned:
            raise HTTPException(status_code=400, detail="No speakable text provided.")

        try:
            wav_bytes = await active_tts.synthesize_wav(cleaned)
        except TTSError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return Response(content=wav_bytes, media_type="audio/wav")

    @app.post("/api/voice/dataset/init")
    async def init_dataset() -> dict[str, str]:
        dataset_dir = resolved_settings.data_dir / "voice_dataset"
        metadata_path = init_voice_dataset(dataset_dir)
        return {
            "dataset_dir": str(dataset_dir),
            "metadata_path": str(metadata_path),
        }

    # ------------------------------------------------------------------
    # Persistent Projects & Tasks
    # ------------------------------------------------------------------

    @app.get("/api/projects", response_model=list[ProjectItem])
    async def list_projects(status: ProjectStatus | None = None) -> list[ProjectItem]:
        return store.list_projects(status=status)

    @app.post("/api/projects", response_model=ProjectItem)
    async def create_project(request: CreateProjectRequest) -> ProjectItem:
        try:
            return store.create_project(
                request.title,
                description=request.description,
                status=request.status,
                progress_pct=request.progress_pct,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.patch("/api/projects/{project_id}", response_model=ProjectItem)
    async def update_project(project_id: int, request: UpdateProjectRequest) -> ProjectItem:
        try:
            updated = store.update_project(
                project_id,
                title=request.title,
                description=request.description,
                status=request.status,
                progress_pct=request.progress_pct,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        return updated

    @app.delete("/api/projects/{project_id}")
    async def delete_project(project_id: int) -> dict[str, bool]:
        if not store.delete_project(project_id):
            raise HTTPException(status_code=404, detail="Project not found.")
        return {"deleted": True}

    @app.get("/api/tasks", response_model=list[TaskItem])
    async def list_tasks(
        project_id: int | None = None,
        include_done: bool = True,
    ) -> list[TaskItem]:
        return store.list_tasks(project_id=project_id, include_done=include_done)

    @app.post("/api/tasks", response_model=TaskItem)
    async def create_task(request: CreateTaskRequest) -> TaskItem:
        try:
            return store.create_task(
                request.title,
                project_id=request.project_id,
                due_date=request.due_date,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.patch("/api/tasks/{task_id}", response_model=TaskItem)
    async def update_task(task_id: int, request: UpdateTaskRequest) -> TaskItem:
        try:
            updated = store.update_task(
                task_id,
                title=request.title,
                done=request.done,
                due_date=request.due_date,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Task not found.")
        return updated

    @app.delete("/api/tasks/{task_id}")
    async def delete_task(task_id: int) -> dict[str, bool]:
        if not store.delete_task(task_id):
            raise HTTPException(status_code=404, detail="Task not found.")
        return {"deleted": True}

    # ------------------------------------------------------------------
    # 3D Avatar Configuration (Phase 8 + Customizer)
    # ------------------------------------------------------------------

    def _avatar_dir() -> Path:
        return resolved_settings.data_dir / "avatar"

    def _load_avatar_config() -> AvatarAppearance:
        cfg_file = _avatar_dir() / "avatar_config.json"
        if cfg_file.exists():
            try:
                return AvatarAppearance.model_validate_json(cfg_file.read_text(encoding="utf-8"))
            except Exception:
                pass
        return default_sean_avatar_config()

    def _active_glb_path(cfg: AvatarAppearance) -> Path | None:
        if cfg.model_mode == "stylized":
            return None
        custom_glb = _avatar_dir() / "custom.glb"
        user_default_glb = _avatar_dir() / "sean.glb"
        bundled_default_glb = STATIC_DIR / "models" / "sean.glb"
        if custom_glb.exists() and custom_glb.is_file():
            return custom_glb
        if cfg.model_mode != "custom" and user_default_glb.exists() and user_default_glb.is_file():
            return user_default_glb
        if user_default_glb.exists() and user_default_glb.is_file():
            return user_default_glb
        if is_frozen() and bundled_default_glb.exists() and bundled_default_glb.is_file():
            return bundled_default_glb
        return None

    @app.get("/api/system/overview")
    async def system_overview() -> dict[str, Any]:
        """Return real runtime capabilities, active tools, and persistence counts."""
        if orchestrator is not None:
            provider = orchestrator.provider_name
            model = orchestrator.model_name
            ready = True
            detail = "Injected orchestrator ready."
        else:
            ready, detail = resolved_settings.check_provider_readiness()
            provider = resolved_settings.llm_provider
            model = _active_model_name(resolved_settings)

        memories = store.list_memories(limit=1000)
        traits = store.get_profile()
        boundaries = store.list_boundaries(active_only=False)
        rules = store.list_behavioral_rules()
        conversations = store.list_conversations(limit=15)
        feedback_events = store.list_feedback()
        projects = store.list_projects()
        tasks = store.list_tasks()
        cfg = _load_avatar_config()
        active_glb = _active_glb_path(cfg)
        tools_catalog = [
            {
                "name": tool.name,
                "permission": tool.permission,
                "description": tool.description,
            }
            for tool in active_tools.list_tools()
        ]
        return {
            "app": resolved_settings.app_name,
            "workspace": "MIRROR 1.0",
            "llm": {
                "provider": provider,
                "model": model,
                "ready": ready,
                "detail": detail,
            },
            "counts": {
                "conversations": len(conversations),
                "memories": len(memories),
                "profile_traits": len(traits),
                "active_boundaries": sum(1 for b in boundaries if b.active),
                "approved_rules": sum(1 for r in rules if r.status == "approved"),
                "pending_rules": sum(1 for r in rules if r.status == "candidate"),
                "feedback_events": len(feedback_events),
                "projects": len(projects),
                "open_tasks": sum(1 for t in tasks if not t.done),
            },
            "tools": tools_catalog,
            "capabilities": [
                {
                    "name": "Tri-Perspective Reasoning & Emotional Coach",
                    "status": "implemented",
                    "detail": (
                        "Adaptive voice + IndependentCritic + intent-based Emotional Expression "
                        "Coach (Situation -> Feeling -> Reason -> Need)."
                    ),
                },
                {
                    "name": "Auto Memory, Style Learning & Rolling Summaries",
                    "status": "implemented",
                    "detail": (
                        "SQLite FTS5 hybrid recall + boundary-safe inferred traits/memories + "
                        "rolling summaries on long chats."
                    ),
                },
                {
                    "name": "Persistent Projects & Safe Python Sandbox",
                    "status": "implemented",
                    "detail": (
                        "SQLite project/task progress tracking + isolated AST-checked Python "
                        "practice runner."
                    ),
                },
                {
                    "name": "Multi-Step Task Navigator & Feedback Rules",
                    "status": "implemented",
                    "detail": "Bounded step planning, tool execution, rule reflection & rollback.",
                },
                {
                    "name": "Customizable 3D Twin & Universal Lip Sync",
                    "status": "implemented",
                    "detail": (
                        f"GLB model active ({active_glb.name}) with blendshape/jaw lip sync."
                        if active_glb is not None
                        else f"Customizable stylized 3D twin active ({cfg.hoodie_top_color})."
                    ),
                },
                {
                    "name": "Custom Voice Training (Piper)",
                    "status": "experimental",
                    "detail": (
                        "60/120 voice clips recorded; awaiting remaining clips + Colab export."
                    ),
                },
                {
                    "name": "Backup Groq Cloud Provider",
                    "status": "planned",
                    "detail": "Configured in settings schema; adapter not yet implemented.",
                },
            ],
            "recent_conversations": [c.model_dump() for c in conversations[:6]],
            "recent_feedback": [f.model_dump() for f in feedback_events[:6]],
        }

    @app.get("/api/avatar/config", response_model=AvatarAppearance)
    async def avatar_config() -> AvatarAppearance:
        return _load_avatar_config()

    @app.put("/api/avatar/config", response_model=AvatarAppearance)
    async def update_avatar_config(request: AvatarAppearance) -> AvatarAppearance:
        avatar_dir = _avatar_dir()
        avatar_dir.mkdir(parents=True, exist_ok=True)
        (avatar_dir / "avatar_config.json").write_text(
            request.model_dump_json(indent=2),
            encoding="utf-8",
        )
        return request

    @app.post("/api/avatar/upload")
    async def upload_avatar_glb(request: AvatarUploadRequest) -> dict[str, object]:
        try:
            raw = base64.b64decode(request.data_base64, validate=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid base64 upload: {exc}") from exc
        if not raw.startswith(b"glTF"):
            raise HTTPException(
                status_code=400,
                detail="Uploaded file is not a valid binary .glb (glTF header missing).",
            )
        avatar_dir = _avatar_dir()
        avatar_dir.mkdir(parents=True, exist_ok=True)
        target = avatar_dir / "custom.glb"
        target.write_bytes(raw)
        cfg = _load_avatar_config().model_copy(update={"model_mode": "custom"})
        (avatar_dir / "avatar_config.json").write_text(
            cfg.model_dump_json(indent=2),
            encoding="utf-8",
        )
        return {"uploaded": True, "bytes": len(raw), "model_url": "/api/avatar/model"}

    @app.post("/api/avatar/reset")
    async def reset_avatar() -> dict[str, object]:
        custom_glb = _avatar_dir() / "custom.glb"
        if custom_glb.exists():
            custom_glb.unlink()
        cfg = default_sean_avatar_config()
        if (_avatar_dir() / "avatar_config.json").exists():
            (_avatar_dir() / "avatar_config.json").unlink()
        return {"reset": True, "config": cfg.model_dump()}

    @app.get("/api/avatar/status")
    async def avatar_status() -> dict[str, object]:
        cfg = _load_avatar_config()
        active_glb = _active_glb_path(cfg)
        exists = active_glb is not None
        bedroom_glb = STATIC_DIR / "models" / "bedroom.glb"
        has_blender_bedroom = bedroom_glb.exists()
        return {
            "has_custom_model": exists,
            "model_mode": cfg.model_mode,
            "model_url": "/api/avatar/model" if exists else None,
            "expected_path": "data/avatar/sean.glb",
            "has_blender_bedroom": has_blender_bedroom,
            "bedroom_model_url": "/static/models/bedroom.glb" if has_blender_bedroom else None,
        }

    @app.get("/api/avatar/model")
    async def avatar_model() -> FileResponse:
        cfg = _load_avatar_config()
        active_glb = _active_glb_path(cfg)
        if active_glb is None:
            raise HTTPException(
                status_code=404,
                detail="No custom GLB model active.",
            )
        return FileResponse(active_glb, media_type="model/gltf-binary")

    # ------------------------------------------------------------------
    # Music Helper (Phase 1: Curriculum & Navigation API)
    # ------------------------------------------------------------------

    @app.get("/api/music/curriculum")
    async def music_curriculum(
        instrument: InstrumentKind | None = None,
        level: SkillLevel | None = None,
    ) -> dict[str, Any]:
        """Return Guitar/Piano overviews and ordered progressive lessons."""
        lessons = [
            lesson.model_dump()
            for lesson in list_lessons(instrument=instrument, level=level)
        ]
        return {
            "instruments": INSTRUMENT_OVERVIEW,
            "lessons": lessons,
        }

    @app.get("/api/music/lessons/{lesson_id}")
    async def music_lesson_detail(lesson_id: str) -> dict[str, Any]:
        """Return full teaching metadata for one Guitar or Piano lesson."""
        lesson = get_lesson(lesson_id)
        if lesson is None:
            raise HTTPException(status_code=404, detail="Music lesson not found.")
        return lesson.model_dump()

    @app.post("/api/music/teach", response_model=MusicTeachResponse)
    async def music_teach(request: dict[str, Any]) -> MusicTeachResponse:
        """Return S.E.A.N.'s spoken/written coaching line for a lesson stage."""
        lesson_id = str(request.get("lesson_id", "")).strip()
        stage = str(request.get("stage", "explanation")).strip() or "explanation"
        question = str(request.get("question", "")).strip()
        lesson = get_lesson(lesson_id)
        if lesson is None:
            raise HTTPException(status_code=404, detail="Music lesson not found.")
        llm = resolve_reflection_llm() if question else None
        return await generate_teaching_line(lesson, stage, llm=llm, question=question)

    @app.post("/api/music/analyze-audio", response_model=AudioEvaluationResult)
    async def music_analyze_audio(summary: AudioAttemptSummary) -> AudioEvaluationResult:
        """Evaluate browser microphone observations honestly against the lesson target."""
        lesson = get_lesson(summary.lesson_id)
        if lesson is None:
            raise HTTPException(status_code=404, detail="Music lesson not found.")
        return evaluate_audio_attempt(lesson, summary)

    @app.post("/api/music/analyze-visual", response_model=VisualEvaluationResult)
    async def music_analyze_visual(summary: VisualAttemptSummary) -> VisualEvaluationResult:
        """Evaluate local hand/posture observations without claiming invisible precision."""
        lesson = get_lesson(summary.lesson_id)
        if lesson is None:
            raise HTTPException(status_code=404, detail="Music lesson not found.")
        return evaluate_visual_attempt(lesson, summary)

    @app.post("/api/music/complete-attempt", response_model=CombinedAttemptFeedback)
    async def music_complete_attempt(
        request: CombinedAttemptRequest,
    ) -> CombinedAttemptFeedback:
        """Evaluate combined audio+visual attempt, persist progress, and return feedback."""
        lesson = get_lesson(request.audio.lesson_id)
        if lesson is None:
            raise HTTPException(status_code=404, detail="Music lesson not found.")
        llm = resolve_reflection_llm()
        result = await evaluate_combined_attempt(lesson, request, llm=llm)
        store.record_music_attempt(
            lesson_id=lesson.id,
            instrument=lesson.instrument,
            level=lesson.level,
            title=lesson.title,
            status=result.overall_status,
            score=result.score,
            confidence=result.audio_result.confidence,
            issues=result.priority_improvements,
            feedback_summary=result.feedback_message,
            mastered_now=result.mastered_now,
        )
        return result

    @app.get("/api/music/progress")
    async def music_progress(instrument: InstrumentKind | None = None) -> dict[str, Any]:
        """Return mastery counts, lesson statuses, recurring issues, recent attempts & goals."""
        progress_rows = store.list_music_progress(instrument=instrument)
        attempts = store.list_music_attempts(instrument=instrument, limit=12)
        goals = store.list_music_goals(instrument=instrument)
        guitar_total = len(list_lessons(instrument="guitar"))
        piano_total = len(list_lessons(instrument="piano"))
        guitar_mastered = sum(
            1 for p in progress_rows if p.instrument == "guitar" and p.mastered
        )
        piano_mastered = sum(
            1 for p in progress_rows if p.instrument == "piano" and p.mastered
        )
        return {
            "summary": {
                "guitar_mastered": guitar_mastered,
                "guitar_total": guitar_total,
                "piano_mastered": piano_mastered,
                "piano_total": piano_total,
                "total_attempts": len(attempts),
            },
            "lessons_progress": [p.model_dump() for p in progress_rows],
            "recent_attempts": [a.model_dump() for a in attempts],
            "goals": [g.model_dump() for g in goals],
        }

    @app.post("/api/music/goals", response_model=MusicGoalItem)
    async def create_music_goal(request: CreateMusicGoalRequest) -> MusicGoalItem:
        try:
            return store.create_music_goal(
                request.instrument,
                request.goal_text,
                target_date=request.target_date,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.patch("/api/music/goals/{goal_id}", response_model=MusicGoalItem)
    async def update_music_goal(
        goal_id: int,
        request: UpdateMusicGoalRequest,
    ) -> MusicGoalItem:
        try:
            updated = store.update_music_goal(
                goal_id,
                done=request.done,
                goal_text=request.goal_text,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if updated is None:
            raise HTTPException(status_code=404, detail="Practice goal not found.")
        return updated

    @app.delete("/api/music/goals/{goal_id}")
    async def delete_music_goal(goal_id: int) -> dict[str, bool]:
        if not store.delete_music_goal(goal_id):
            raise HTTPException(status_code=404, detail="Practice goal not found.")
        return {"deleted": True}

    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app


def __getattr__(name: str) -> Any:
    """Provide lazy `app` attribute for ASGI runners without eager import-time DB creation."""
    if name == "app":
        return create_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
