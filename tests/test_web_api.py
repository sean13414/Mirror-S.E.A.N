"""API and UI integration tests for the FastAPI web layer."""

import base64
import json
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.orchestrator import SeanOrchestrator


class StubProvider(LLMProvider):
    @property
    def provider_name(self) -> str:
        return "stub"

    @property
    def model_name(self) -> str:
        return "stub-v1"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        return LLMResponse(
            text=f"Echo: {messages[-1].content}",
            model=self.model_name,
            provider=self.provider_name,
        )

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        yield "Echo: "
        yield messages[-1].content


def test_index_and_health_when_api_key_missing(tmp_path: Path) -> None:
    settings = Settings(
        _env_file=None,
        llm_provider="gemini",
        gemini_api_key=None,
        data_dir=tmp_path,
    )
    client = TestClient(create_app(settings=settings))

    page = client.get("/")
    assert page.status_code == 200
    assert "S.E.A.N." in page.text

    health = client.get("/api/health")
    assert health.status_code == 200
    payload = health.json()
    assert payload["ready"] is False
    assert "SEAN_GEMINI_API_KEY" in payload["detail"]


def test_chat_and_stream_endpoints_with_persistent_store(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "api.db")
    retriever = MemoryRetriever(store)
    orchestrator = SeanOrchestrator(StubProvider(), memory_store=store, retriever=retriever)
    settings = Settings(_env_file=None, data_dir=tmp_path)
    client = TestClient(
        create_app(
            settings=settings,
            orchestrator=orchestrator,
            memory_store=store,
            retriever=retriever,
        )
    )

    res = client.post("/api/chat", json={"message": "Hello SEAN"})
    assert res.status_code == 200
    body = res.json()
    conv_id = body["conversation_id"]
    assert conv_id is not None
    assert body["reply"] == "Echo: Hello SEAN"
    assert body["emotional_intent"] == "none"

    coach_res = client.post("/api/chat", json={"message": "Teach me how to express my feelings."})
    assert coach_res.status_code == 200
    coach_body = coach_res.json()
    assert coach_body["support_mode"] == "expression_coach"
    assert coach_body["emotional_intent"] == "express_feelings"

    img_res = client.post(
        "/api/chat",
        json={
            "message": "Check this photo",
            "attachments": [
                {
                    "name": "photo.png",
                    "mime_type": "image/png",
                    "data_base64": "iVBORw0KGgo=",
                }
            ],
        },
    )
    assert img_res.status_code == 200
    assert img_res.json()["reply"] == "Echo: Check this photo"

    # Streaming continuation into the same conversation
    stream_res = client.post(
        "/api/chat/stream",
        json={"message": "Stream test", "conversation_id": conv_id},
    )
    assert stream_res.status_code == 200
    events = [
        json.loads(line.removeprefix("data: "))
        for line in stream_res.text.splitlines()
        if line.startswith("data: ")
    ]
    assert events[0]["conversation_id"] == conv_id
    assert events[0]["meta"]["support_mode"] == "standard"
    deltas = "".join(item["delta"] for item in events if "delta" in item)
    assert deltas == "Echo: Stream test"
    assert events[-1] == {"done": True}

    # Conversation detail should contain all 4 persisted turns
    detail = client.get(f"/api/conversations/{conv_id}")
    assert detail.status_code == 200
    messages = detail.json()["messages"]
    assert [(m["role"], m["content"]) for m in messages] == [
        ("user", "Hello SEAN"),
        ("assistant", "Echo: Hello SEAN"),
        ("user", "Stream test"),
        ("assistant", "Echo: Stream test"),
    ]

    assert client.delete(f"/api/conversations/{conv_id}").status_code == 200
    assert client.get(f"/api/conversations/{conv_id}").status_code == 404


def test_memory_profile_and_boundary_endpoints(tmp_path: Path) -> None:
    settings = Settings(
        _env_file=None,
        llm_provider="gemini",
        gemini_api_key=None,
        data_dir=tmp_path,
    )
    client = TestClient(create_app(settings=settings))

    created = client.post(
        "/api/memories",
        json={
            "content": "User learns best by building practical experiments.",
            "category": "learning",
        },
    )
    assert created.status_code == 200
    mem_id = created.json()["id"]

    search = client.get("/api/memories/search", params={"q": "practical experiments"})
    assert search.status_code == 200
    assert len(search.json()) == 1
    assert search.json()[0]["memory"]["id"] == mem_id

    trait = client.put(
        "/api/profile",
        json={
            "domain": "learning",
            "key": "python_level",
            "value": "fundamentals + functions + lists",
            "confidence": "explicitly_confirmed",
            "source": "user_provided",
        },
    )
    assert trait.status_code == 200
    assert len(client.get("/api/profile").json()) == 1

    boundary = client.put(
        "/api/boundaries",
        json={"name": "ExternalChannel", "reason": "Belongs to family, not user."},
    )
    assert boundary.status_code == 200
    assert len(client.get("/api/boundaries").json()) == 1

    assert client.delete(f"/api/memories/{mem_id}").status_code == 200
    assert client.delete("/api/profile/learning/python_level").status_code == 200
    assert client.delete("/api/boundaries/ExternalChannel").status_code == 200


def test_mirror_memory_edit_and_system_overview_endpoints(tmp_path: Path) -> None:
    settings = Settings(
        _env_file=None,
        llm_provider="gemini",
        gemini_api_key=None,
        data_dir=tmp_path,
    )
    client = TestClient(create_app(settings=settings))

    created = client.post(
        "/api/memories",
        json={"content": "Original memory note.", "category": "general"},
    )
    assert created.status_code == 200
    mem_id = created.json()["id"]

    updated = client.patch(
        f"/api/memories/{mem_id}",
        json={"content": "Updated memory note.", "category": "learning"},
    )
    assert updated.status_code == 200
    assert updated.json()["content"] == "Updated memory note."
    assert updated.json()["category"] == "learning"

    # FTS5 search reflects updated content automatically
    search = client.get("/api/memories/search", params={"q": "Updated memory"})
    assert search.status_code == 200
    assert search.json()[0]["memory"]["id"] == mem_id

    overview = client.get("/api/system/overview")
    assert overview.status_code == 200
    ov = overview.json()
    assert ov["workspace"] == "MIRROR 1.0"
    assert ov["counts"]["memories"] == 1
    assert len(ov["tools"]) >= 4
    assert any(c["status"] == "implemented" for c in ov["capabilities"])

    page = client.get("/")
    assert page.status_code == 200
    assert "MIRROR" in page.text
    assert 'data-mode="avatar"' in page.text
    assert 'data-mode="chat"' in page.text
    assert 'id="view-intelligence"' in page.text
    assert 'id="view-navigation"' in page.text
    assert 'id="view-settings"' in page.text
    assert 'id="expression-coach-drawer"' in page.text
    assert 'id="mode-coach-toggle-btn"' in page.text
    assert 'id="ec-practice-btn"' in page.text
    assert 'accept="image/*,application/pdf,audio/*' in page.text

    js_res = client.get("/static/app.js")
    assert js_res.status_code == 200
    assert "assembleExpressionDraft" in js_res.text

    css_res = client.get("/static/style.css")
    assert css_res.status_code == 200
    assert ".expression-coach-drawer" in css_res.text

    standalone_js = client.get("/static/standalone_api.js")
    assert standalone_js.status_code == 200
    assert "SeanStandalone" in standalone_js.text

    manifest = client.get("/static/manifest.webmanifest")
    assert manifest.status_code == 200


def test_build_ipad_bundle_generates_clean_static_app(tmp_path: Path) -> None:
    from scripts.build_ipad_bundle import build_ipad_bundle

    out_dir = build_ipad_bundle(tmp_path / "ipad_mirror")
    index_html = (out_dir / "index.html").read_text(encoding="utf-8")
    assert "window.__MIRROR_STANDALONE__ = true" in index_html
    assert '"./static/standalone_api.js' in index_html
    assert 'href="./manifest.webmanifest"' in index_html
    assert '"/static/' not in index_html
    assert (out_dir / "static" / "standalone_api.js").exists()
    assert (out_dir / "sw.js").exists()
    assert (out_dir / "manifest.webmanifest").exists()
    assert (out_dir / "static" / "vendor" / "three.min.js").exists()
    assert not (out_dir / ".env").exists()
    assert not (out_dir / "sean.db").exists()


def test_projects_tasks_and_avatar_customizer_endpoints(tmp_path: Path) -> None:
    store = MemoryStore(tmp_path / "proj_avatar.db")
    retriever = MemoryRetriever(store)
    orchestrator = SeanOrchestrator(StubProvider(), memory_store=store, retriever=retriever)
    settings = Settings(_env_file=None, data_dir=tmp_path)
    client = TestClient(
        create_app(
            settings=settings,
            orchestrator=orchestrator,
            memory_store=store,
            retriever=retriever,
        )
    )

    # Persistent Projects & Tasks API
    proj_res = client.post(
        "/api/projects",
        json={"title": "Voice Dataset", "description": "Record remaining clips"},
    )
    assert proj_res.status_code == 200
    proj_id = proj_res.json()["id"]

    task_res = client.post(
        "/api/tasks",
        json={"title": "Record 10 warm-up lines", "project_id": proj_id},
    )
    assert task_res.status_code == 200
    task_id = task_res.json()["id"]

    done_res = client.patch(f"/api/tasks/{task_id}", json={"done": True})
    assert done_res.status_code == 200
    assert done_res.json()["done"] is True

    projects_list = client.get("/api/projects").json()
    assert projects_list[0]["progress_pct"] == 100

    # Avatar config PUT + GLB upload/reset validation
    cfg = client.get("/api/avatar/config").json()
    cfg["skin_color"] = "#d49b72"
    cfg["model_mode"] = "stylized"
    put_res = client.put("/api/avatar/config", json=cfg)
    assert put_res.status_code == 200
    assert put_res.json()["skin_color"] == "#d49b72"
    assert client.get("/api/avatar/status").json()["model_mode"] == "stylized"

    bad_upload = client.post(
        "/api/avatar/upload",
        json={
            "filename": "fake.glb",
            "data_base64": base64.b64encode(b"NOT_GLTF").decode("ascii"),
        },
    )
    assert bad_upload.status_code == 400

    good_upload = client.post(
        "/api/avatar/upload",
        json={
            "filename": "sean_custom.glb",
            "data_base64": base64.b64encode(b"glTF\x02\x00\x00\x00").decode("ascii"),
        },
    )
    assert good_upload.status_code == 200
    assert good_upload.json()["uploaded"] is True
    assert client.get("/api/avatar/status").json()["has_custom_model"] is True

    reset_res = client.post("/api/avatar/reset")
    assert reset_res.status_code == 200
    assert reset_res.json()["reset"] is True
    assert client.get("/api/avatar/config").json()["model_mode"] == "auto"

    # UI shell includes new Navigation Projects & Settings Avatar Customizer hooks
    page = client.get("/")
    assert 'id="projects-add-form"' in page.text
    assert 'id="avatar-customizer-form"' in page.text
    assert 'id="studio-props-dock"' in page.text
    assert 'id="studio-prop-guitar"' in page.text
    assert 'id="studio-prop-piano"' in page.text
    assert 'id="studio-prop-memory"' in page.text
    assert 'id="studio-prop-projects"' in page.text
    assert 'id="studio-prop-intel"' in page.text
    assert 'id="studio-prop-settings"' in page.text
    assert 'id="workspace-theme-select"' in page.text
    assert 'id="hero-code-card"' in page.text
    assert "right-collapsed" in page.text
    assert "hero-speech-hidden" in page.text
    avatar_js = client.get("/static/avatar.js")
    assert avatar_js.status_code == 200
    assert "reloadAppearance" in avatar_js.text
    assert "heroLaptopState" in avatar_js.text
    assert "setSceneOverlayHandler" in avatar_js.text
    assert "InstancedMesh" in avatar_js.text
    assert "MeshPhysicalMaterial" in avatar_js.text
    assert "PMREMGenerator" in avatar_js.text
    assert "LightProbe" in avatar_js.text
    assert "makeErosionNoiseMaps" in avatar_js.text
    assert "makePosterArtTexture" in avatar_js.text
    assert "bedroom_cycles_env.png" in avatar_js.text
    assert "createHeroPhysicsSystem" in avatar_js.text
    assert "updateBedSoftBody" in avatar_js.text
    assert "spawnBedRipple" in avatar_js.text
    assert "applyHeroCamera" in avatar_js.text
    assert "hero-reset-view-btn" in page.text
    assert "hero-reset-room-btn" in page.text
    status_payload = client.get("/api/avatar/status").json()
    assert "has_blender_bedroom" in status_payload
    assert Path("scripts/generate_bedroom_blender.py").exists()
