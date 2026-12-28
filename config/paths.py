"""Runtime path resolution for source-tree development and frozen Windows builds."""

from __future__ import annotations

import os
import sys
from pathlib import Path


def is_frozen() -> bool:
    """Return True when executing inside a frozen PyInstaller bundle."""
    return bool(getattr(sys, "frozen", False))


def get_bundle_dir() -> Path:
    """Return the read-only bundle root containing code and packaged static assets."""
    if is_frozen():
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            return Path(meipass).resolve()
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def get_app_dir() -> Path:
    """Return the writable application root folder (contains `.env` next to MIRROR.exe)."""
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def get_env_file_path() -> Path:
    """Return the user configuration `.env` file path beside the executable or repo root."""
    return get_app_dir() / ".env"


def get_default_data_dir() -> Path:
    """Return the persistent user data directory.

    In frozen Windows builds this defaults to ``%LOCALAPPDATA%\\MIRROR\\data`` so
    user databases, memories, uploaded avatars, and logs survive ZIP upgrades.
    In source development this preserves relative ``Path("data")``.
    """
    if is_frozen():
        override = os.environ.get("SEAN_DATA_DIR", "").strip()
        if override:
            candidate = Path(override).expanduser()
            return candidate if candidate.is_absolute() else (get_app_dir() / candidate)
        local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
        if local_app_data:
            return Path(local_app_data) / "MIRROR" / "data"
        return Path.home() / "AppData" / "Local" / "MIRROR" / "data"
    return Path("data")


def get_static_dir() -> Path:
    """Return the bundled web UI and 3D assets directory."""
    return get_bundle_dir() / "interfaces" / "web" / "static"


def get_default_log_dir() -> Path:
    """Return the directory for desktop/server diagnostics logs."""
    return get_default_data_dir()
