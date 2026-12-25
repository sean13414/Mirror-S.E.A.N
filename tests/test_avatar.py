"""Unit and API tests for Phase 8 3D Animated Avatar configuration and static assets."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.avatar import AvatarAppearance, default_sean_avatar_config


def test_default_avatar_matches_character_spec() -> None:
    cfg = default_sean_avatar_config()
    assert cfg.name == "S.E.A.N."
    assert cfg.age_profile == "14-15"
    assert cfg.hoodie_top_color == "#facc15"
    assert cfg.hoodie_bottom_color == "#2563eb"
    assert cfg.pants_color == "#111827"
    assert cfg.target_fps == 30

    with pytest.raises(ValidationError):
        AvatarAppearance(hoodie_top_color="yellow")


def test_avatar_config_endpoint_and_static_assets_serve_cleanly(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, gemini_api_key=None, data_dir=tmp_path)
    client = TestClient(create_app(settings=settings))

    cfg_res = client.get("/api/avatar/config")
    assert cfg_res.status_code == 200
    body = cfg_res.json()
    assert body["name"] == "S.E.A.N."
    assert body["hoodie_top_color"] == "#facc15"
    assert body["hoodie_bottom_color"] == "#2563eb"
    assert body["pants_color"] == "#111827"

    # Bundled Three.js, GLTFLoader, and avatar.js must serve cleanly offline
    assert client.get("/static/vendor/three.min.js").status_code == 200
    assert client.get("/static/vendor/GLTFLoader.js").status_code == 200
    avatar_js = client.get("/static/avatar.js")
    assert avatar_js.status_code == 200
    assert "initSeanAvatarModule" in avatar_js.text
    assert "working_laptop" in avatar_js.text
    assert "buildChair" in avatar_js.text
    assert "seanSpeakLine" in avatar_js.text
    assert "pointerdown" in avatar_js.text
    assert "tryLoadCustomGlb" in avatar_js.text
    assert "setupGlbMouthRig" in avatar_js.text
    assert "syncGlbMouth" in avatar_js.text
    assert "attachAudioElement" in avatar_js.text

    # Avatar GLB status & model route
    status_missing = client.get("/api/avatar/status")
    assert status_missing.status_code == 200
    assert status_missing.json()["has_custom_model"] is False
    assert client.get("/api/avatar/model").status_code == 404

    avatar_dir = tmp_path / "avatar"
    avatar_dir.mkdir(parents=True)
    (avatar_dir / "sean.glb").write_bytes(b"glTF\x02\x00\x00\x00")
    status_ready = client.get("/api/avatar/status")
    assert status_ready.status_code == 200
    assert status_ready.json()["has_custom_model"] is True
    model_res = client.get("/api/avatar/model")
    assert model_res.status_code == 200
    assert model_res.content.startswith(b"glTF")

    page = client.get("/")
    assert page.status_code == 200
    assert "avatar-stage" in page.text
    assert "/static/avatar.js" in page.text
