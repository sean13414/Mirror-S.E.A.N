"""Tests for the transparent Windows desktop pet overlay, bridge, and speech worker."""

from pathlib import Path

from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.desktop.pet import (
    OVERLAY_HEIGHT,
    OVERLAY_WIDTH,
    TRANSPARENT_KEY_HEX,
    DesktopPetBridge,
    apply_winforms_transparency,
)
from interfaces.web.app import create_app


class _FakeWindow:
    def __init__(self) -> None:
        self.moves: list[tuple[int, int]] = []
        self.js_calls: list[str] = []
        self.destroyed = False

    def move(self, x: int, y: int) -> None:
        self.moves.append((x, y))

    def evaluate_js(self, script: str) -> None:
        self.js_calls.append(script)

    def destroy(self) -> None:
        self.destroyed = True


def test_avatar_overlay_endpoint_and_always_visible_chatbox(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, data_dir=tmp_path, gemini_api_key=None)
    client = TestClient(create_app(settings=settings))

    overlay = client.get("/avatar-overlay")
    assert overlay.status_code == 200
    assert 'data-overlay="true"' in overlay.text
    assert "/static/avatar.js" in overlay.text
    assert 'id="overlay-chat-form" class="overlay-chat-bar"' in overlay.text
    assert "overlay-mute-btn" in overlay.text
    assert "focus_window" in overlay.text

    avatar_js = client.get("/static/avatar.js")
    assert avatar_js.status_code == 200
    assert "pywebviewready" in avatar_js.text
    assert "move_to" in avatar_js.text
    assert "begin_drag" in avatar_js.text
    assert "step_drag" in avatar_js.text
    assert "setTypingPause" in avatar_js.text
    assert "SPONTANEOUS_QUIPS" in avatar_js.text


def test_desktop_pet_bridge_clamps_moves_and_destroys() -> None:
    bridge = DesktopPetBridge(
        base_url="http://127.0.0.1:8000",
        screen_width=1536,
        screen_height=816,
        enable_native_speech=False,
    )
    fake_win = _FakeWindow()
    bridge.bind_window(fake_win)

    assert bridge.get_screen_bounds() == {"width": 1536, "height": 816}

    bridge.move_to(-50, 5000)
    assert fake_win.moves[-1] == (0, 816 - OVERLAY_HEIGHT)

    bridge.move_to(5000, -10)
    assert fake_win.moves[-1] == (1536 - OVERLAY_WIDTH, 0)

    assert bridge.speak("Hello") is False
    bridge.stop_speaking()
    assert "endSpeechSession" in fake_win.js_calls[-1]
    assert "setState('idle')" in fake_win.js_calls[-1]
    assert bridge.focus_window() is False
    assert bridge.begin_drag() is False
    assert bridge.step_drag() == {"active": False, "moved": False}
    bridge.end_drag()

    bridge.quit_pet()
    assert fake_win.destroyed is True
    assert TRANSPARENT_KEY_HEX == "#000000"
    assert apply_winforms_transparency(fake_win) is False


def test_desktop_pet_open_chat_and_background_server(monkeypatch) -> None:
    import os

    from interfaces.web import server as bg_server

    opened: list[str] = []
    monkeypatch.setattr(os, "startfile", lambda url: opened.append(url), raising=False)

    bridge = DesktopPetBridge(base_url="http://127.0.0.1:8000", enable_native_speech=False)
    assert bridge.open_chat() is True
    assert opened == ["http://127.0.0.1:8000/"]

    # ensure_background_server must short-circuit cleanly when already healthy
    monkeypatch.setattr(bg_server, "is_server_running", lambda host, port, timeout=0.8: True)
    spawned: list[object] = []
    monkeypatch.setattr(bg_server.subprocess, "Popen", lambda *a, **k: spawned.append(a))
    assert bg_server.ensure_background_server("127.0.0.1", 8000) is True
    assert spawned == []


def test_overlay_and_hero_interaction_contracts(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, data_dir=tmp_path, gemini_api_key=None)
    client = TestClient(create_app(settings=settings))

    overlay = client.get("/avatar-overlay")
    assert overlay.status_code == 200
    assert "pointerenter" in overlay.text
    assert "pointer-events: none;" in overlay.text

    avatar_js = client.get("/static/avatar.js")
    assert avatar_js.status_code == 200
    assert "HERO_CLICK_QUIPS" in avatar_js.text
    assert "Opening MIRROR 1.0 in your browser!" in avatar_js.text
    assert "hoverPause" in avatar_js.text
    assert "startSpeechSession" in avatar_js.text
    assert "setSpeechPause" in avatar_js.text
    assert "setEmotionalSupport" in avatar_js.text
    assert "monocleRim" in avatar_js.text
    assert "buildSupportCushion" in avatar_js.text


def test_native_speech_worker_dispatches_word_and_done_callbacks() -> None:
    import io
    from types import SimpleNamespace

    from interfaces.desktop.pet import _NativeSpeechWorker

    worker = _NativeSpeechWorker()
    words: list[str] = []
    done_calls: list[bool] = []
    worker.set_word_callback(words.append)
    worker.set_done_callback(lambda: done_calls.append(True))

    fake_proc = SimpleNamespace(
        stdout=io.StringIO("WORD Hello\nWORD world\nDONE\n"),
    )
    worker._read_loop(fake_proc)  # type: ignore[arg-type]
    assert words == ["Hello", "world"]
    assert done_calls == [True]
