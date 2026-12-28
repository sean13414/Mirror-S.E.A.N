"""Verification tests for MIRROR 1.0 frozen path resolution, launcher, and ZIP hygiene."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx
import pytest

from config import paths as runtime_paths
from config.settings import Settings, get_settings
from interfaces.desktop.mirror_launcher import (
    LOOPBACK_HOST,
    EmbeddedMirrorServer,
    SingleInstanceGuard,
    pick_available_port,
    run_self_check,
    unblock_bundle_zone_identifiers,
)


def test_frozen_paths_separate_bundle_env_and_localappdata(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_exe_dir = tmp_path / "app_extract"
    fake_bundle_dir = fake_exe_dir / "_internal"
    fake_local_app = tmp_path / "LocalAppData"
    fake_exe_dir.mkdir(parents=True)
    fake_bundle_dir.mkdir(parents=True)

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(fake_bundle_dir), raising=False)
    monkeypatch.setattr(sys, "executable", str(fake_exe_dir / "MIRROR.exe"))
    monkeypatch.setenv("LOCALAPPDATA", str(fake_local_app))
    monkeypatch.delenv("SEAN_DATA_DIR", raising=False)

    assert runtime_paths.is_frozen() is True
    assert runtime_paths.get_app_dir() == fake_exe_dir.resolve()
    assert runtime_paths.get_bundle_dir() == fake_bundle_dir.resolve()
    assert runtime_paths.get_env_file_path() == fake_exe_dir.resolve() / ".env"
    assert runtime_paths.get_default_data_dir() == fake_local_app / "MIRROR" / "data"
    assert (
        runtime_paths.get_static_dir()
        == fake_bundle_dir.resolve() / "interfaces" / "web" / "static"
    )

    # User creates `.env` beside MIRROR.exe with blank SEAN_DATA_DIR -> persists in %LOCALAPPDATA%
    (fake_exe_dir / ".env").write_text(
        "SEAN_GEMINI_API_KEY=user-frozen-key\nSEAN_DATA_DIR=\n",
        encoding="utf-8",
    )
    loaded = get_settings()
    assert loaded.gemini_api_key is not None
    assert loaded.gemini_api_key.get_secret_value() == "user-frozen-key"
    assert loaded.data_dir == fake_local_app / "MIRROR" / "data"


def test_embedded_server_starts_serves_first_launch_and_persists_across_upgrade(
    tmp_path: Path,
) -> None:
    data_dir = tmp_path / "persistent_user_data"

    # 1. First launch without API key should still boot cleanly and report Setup Needed
    settings_no_key = Settings(_env_file=None, gemini_api_key=None, data_dir=data_dir)
    free_port = pick_available_port(preferred_port=0)
    assert free_port > 0

    srv1 = EmbeddedMirrorServer(
        settings=settings_no_key,
        host=LOOPBACK_HOST,
        preferred_port=free_port,
    )
    url1 = srv1.start()
    try:
        assert url1.startswith("http://127.0.0.1:")
        report = run_self_check(url1)
        assert report["health"]["status"] == "ok"
        assert report["health"]["ready"] is False
        assert report["index_bytes"] > 1000

        # Save user memory before simulated app upgrade
        mem_res = httpx.post(
            f"{url1}/api/memories",
            json={"content": "User keeps acoustic guitar next to the desk.", "category": "music"},
            timeout=5.0,
        )
        assert mem_res.status_code == 200
    finally:
        srv1.stop()

    # Verify port is freed cleanly after stop()
    rebound_port = pick_available_port(preferred_port=srv1.port)
    assert rebound_port == srv1.port

    # 2. Simulated upgrade launch (new Settings with user API key, same external data_dir)
    settings_upgraded = Settings(
        _env_file=None,
        gemini_api_key="demo-user-key-123",
        data_dir=data_dir,
    )
    srv2 = EmbeddedMirrorServer(
        settings=settings_upgraded,
        host=LOOPBACK_HOST,
        preferred_port=srv1.port,
    )
    url2 = srv2.start()
    try:
        health2 = httpx.get(f"{url2}/api/health", timeout=5.0).json()
        assert health2["ready"] is True
        memories = httpx.get(f"{url2}/api/memories", timeout=5.0).json()
        assert any("acoustic guitar" in m["content"] for m in memories)
        assert (data_dir / "sean.db").is_file()
    finally:
        srv2.stop()


def test_single_instance_mutex_blocks_duplicate_on_windows() -> None:
    guard_a = SingleInstanceGuard(mutex_name="Local\\MIRROR_Test_Mutex_Case")
    guard_b = SingleInstanceGuard(mutex_name="Local\\MIRROR_Test_Mutex_Case")
    try:
        assert guard_a.acquire() is True
        if sys.platform == "win32":
            assert guard_b.acquire() is False
    finally:
        guard_b.release()
        guard_a.release()


def test_build_windows_zip_safety_denylist_helper(tmp_path: Path) -> None:
    from scripts.build_windows_zip import SENSITIVE_FILENAMES, assert_clean_package_tree

    pkg_dir = tmp_path / "MIRROR-1.0-Windows"
    (pkg_dir / "_internal").mkdir(parents=True)
    (pkg_dir / ".env.example").write_text("SEAN_GEMINI_API_KEY=\n", encoding="utf-8")
    (pkg_dir / "README.txt").write_text("MIRROR 1.0\n", encoding="utf-8")
    assert_clean_package_tree(pkg_dir)

    for bad_name in (".env", "API.txt", "sean.db"):
        assert bad_name in SENSITIVE_FILENAMES
        leaked = pkg_dir / bad_name
        leaked.write_text("secret", encoding="utf-8")
        with pytest.raises(RuntimeError, match="Sensitive file blocked"):
            assert_clean_package_tree(pkg_dir)
        leaked.unlink()

    # Check nested metadata sanity doesn't break clean pass
    (pkg_dir / "_internal" / "manifest.json").write_text(json.dumps({"ok": True}), encoding="utf-8")
    assert_clean_package_tree(pkg_dir)


def test_unblock_zone_identifier_clears_motw_on_binaries(tmp_path: Path) -> None:
    dll = tmp_path / "pythonnet" / "runtime" / "Python.Runtime.dll"
    dll.parent.mkdir(parents=True)
    dll.write_bytes(b"MZ_dummy_binary")
    note = tmp_path / "notes.txt"
    note.write_text("leave non-binary alone", encoding="utf-8")

    if sys.platform == "win32":
        with open(f"{dll}:Zone.Identifier", "w", encoding="ascii") as fp:
            fp.write("[ZoneTransfer]\r\nZoneId=3\r\n")
        assert Path(f"{dll}:Zone.Identifier").exists() is True
        removed = unblock_bundle_zone_identifiers(tmp_path)
        assert removed == 1
        assert Path(f"{dll}:Zone.Identifier").exists() is False
    else:
        assert unblock_bundle_zone_identifiers(tmp_path) == 0
