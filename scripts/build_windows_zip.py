"""Build and sanitize the portable MIRROR-1.0-Windows.zip release package.

Usage:
    .\\.venv\\Scripts\\python.exe scripts\\build_windows_zip.py
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SPEC_PATH = PROJECT_ROOT / "mirror.spec"
ENV_EXAMPLE_PATH = PROJECT_ROOT / ".env.example"
DIST_ROOT = PROJECT_ROOT / "dist"
PACKAGE_DIR = DIST_ROOT / "MIRROR-1.0-Windows"
WORK_DIR = PROJECT_ROOT / "build" / "pyinstaller_mirror"
ZIP_PATH = DIST_ROOT / "MIRROR-1.0-Windows.zip"

SENSITIVE_FILENAMES = frozenset(
    {
        ".env",
        ".env.local",
        ".env.production",
        "API.txt",
        "sean.db",
        "test_play.db",
        "user_profile_seed.json",
        "desktop_pet.log",
        "web_server.log",
        "mirror_launcher.log",
        "custom.glb",
        "avatar_config.json",
        "overlay.html",
    }
)
SENSITIVE_SUFFIXES = frozenset({".db", ".sqlite", ".sqlite3", ".log"})
FORBIDDEN_PATH_PARTS = frozenset({"voice_dataset", ".venv", ".git", "__pycache__"})

README_TEXT = """\
MIRROR 1.0 — S.E.A.N. Personal AI Workspace (Windows Portable Edition)
======================================================================

FIRST-LAUNCH SETUP (30 Seconds)
-------------------------------
1. Extract the entire MIRROR-1.0-Windows folder anywhere on your PC
   (for example: Documents\\MIRROR or D:\\MIRROR). Do NOT run directly
   from inside the ZIP preview.
2. Copy `.env.example` and rename the copy to `.env` in this same folder
   (right next to `MIRROR.exe`).
   - Tip in Windows Notepad/Explorer: make sure it is named `.env`, not `.env.txt`.
3. Open `.env` in Notepad and paste your API key:
   - For Google Gemini (default): SEAN_GEMINI_API_KEY=your_api_key_here
   - Or switch SEAN_LLM_PROVIDER=ollama to use a local Ollama server.
4. Double-click `MIRROR.exe`.
   - Windows SmartScreen note: because this first release binary is not yet
     Authenticode-signed, Windows may show "Windows protected your PC".
     Click "More info" -> "Run anyway".
5. MIRROR automatically starts its local loopback server (127.0.0.1) and opens
   the S.E.A.N. workspace. Closing the window cleanly shuts down the backend.

WHERE YOUR DATA IS SAVED
------------------------
By default (`SEAN_DATA_DIR=` left blank in `.env`), MIRROR stores all your
persistent memories, chat history, projects, custom uploaded avatars, and logs
outside this application folder at:

    %LOCALAPPDATA%\\MIRROR\\data

(Or at whatever folder path you set in `SEAN_DATA_DIR` inside `.env`.)

HOW TO UPDATE WITHOUT LOSING YOUR DATA
--------------------------------------
1. Close MIRROR if it is open.
2. Keep a backup of your `.env` file (or note your API key).
3. Download and extract the new MIRROR ZIP into a folder (or replace `MIRROR.exe`
   and `_internal\\`).
4. Copy your `.env` into the new folder alongside `MIRROR.exe`.
5. Launch the new `MIRROR.exe` — all your memories, conversations, Music Helper
   progress, and settings load automatically from `%LOCALAPPDATA%\\MIRROR\\data`.

TROUBLESHOOTING
---------------
- "Key Missing / Setup Needed" banner: Check `.env` exists next to `MIRROR.exe`
  with a valid `SEAN_GEMINI_API_KEY`, then restart `MIRROR.exe`.
- Startup log location: `%LOCALAPPDATA%\\MIRROR\\data\\mirror_launcher.log`.
- Offline Music Helper camera hand-tracking requires internet on first load to
  fetch MediaPipe WebAssembly; microphone & interactive 3D studio work offline.
"""


def assert_clean_package_tree(root_dir: Path) -> None:
    """Abort the release build if any personal data, key, log, or DB slipped in."""
    if not root_dir.is_dir():
        raise RuntimeError(f"Package directory missing: {root_dir}")

    for path in root_dir.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(root_dir)
        lower_name = path.name.lower()
        if path.name in SENSITIVE_FILENAMES or lower_name in {"api.txt", ".env"}:
            raise RuntimeError(f"Sensitive file blocked from Windows ZIP release: {rel}")
        if path.suffix.lower() in SENSITIVE_SUFFIXES:
            raise RuntimeError(f"Database or log file blocked from release: {rel}")
        if any(part.lower() in FORBIDDEN_PATH_PARTS for part in rel.parts):
            raise RuntimeError(f"Forbidden directory artifact blocked from release: {rel}")
        if path.suffix.lower() == ".wav" and "samples" not in rel.parts:
            raise RuntimeError(f"Personal voice WAV file blocked from release: {rel}")


def assert_clean_zip_archive(zip_path: Path) -> None:
    """Inspect every ZIP entry to guarantee zero credentials or user data leaked."""
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.namelist():
            norm = member.replace("\\", "/")
            fname = norm.rsplit("/", 1)[-1]
            lower_name = fname.lower()
            if fname in SENSITIVE_FILENAMES or lower_name in {"api.txt", ".env"}:
                raise RuntimeError(f"Sensitive entry blocked inside ZIP: {norm}")
            if Path(fname).suffix.lower() in SENSITIVE_SUFFIXES:
                raise RuntimeError(f"Database or log entry blocked inside ZIP: {norm}")
            if any(part.lower() in FORBIDDEN_PATH_PARTS for part in norm.split("/")):
                raise RuntimeError(f"Forbidden path inside ZIP: {norm}")
            if lower_name.endswith(".wav") and "/samples/" not in f"/{norm}":
                raise RuntimeError(f"Personal audio WAV blocked inside ZIP: {norm}")


def build_windows_zip(*, clean: bool = True, output_zip: Path | None = None) -> Path:
    """Run PyInstaller `--onedir`, sanitize tree, and bundle `MIRROR-1.0-Windows.zip`."""
    if not SPEC_PATH.is_file():
        raise FileNotFoundError(f"PyInstaller spec not found: {SPEC_PATH}")
    if not ENV_EXAMPLE_PATH.is_file():
        raise FileNotFoundError(f".env.example not found: {ENV_EXAMPLE_PATH}")

    DIST_ROOT.mkdir(parents=True, exist_ok=True)
    if clean and PACKAGE_DIR.exists():
        shutil.rmtree(PACKAGE_DIR)
    if clean and WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)
    if output_zip is None and ZIP_PATH.exists():
        ZIP_PATH.unlink()

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--distpath",
        str(DIST_ROOT),
        "--workpath",
        str(WORK_DIR),
    ]
    if clean:
        cmd.append("--clean")
    cmd.append(str(SPEC_PATH))

    subprocess.run(cmd, cwd=str(PROJECT_ROOT), check=True)

    exe_path = PACKAGE_DIR / "MIRROR.exe"
    internal_dir = PACKAGE_DIR / "_internal"
    if not exe_path.is_file() or not internal_dir.is_dir():
        raise RuntimeError(f"Expected MIRROR.exe and _internal/ under {PACKAGE_DIR}")

    # Prune overlay.html from bundled static files (desktop launcher runs Workspace only)
    overlay_bundled = internal_dir / "interfaces" / "web" / "static" / "overlay.html"
    if overlay_bundled.exists():
        overlay_bundled.unlink()

    (PACKAGE_DIR / "MIRROR.exe.config").write_text(
        '<?xml version="1.0" encoding="utf-8" ?>\n'
        "<configuration>\n"
        "  <runtime>\n"
        '    <loadFromRemoteSources enabled="true" />\n'
        "  </runtime>\n"
        "</configuration>\n",
        encoding="utf-8",
    )
    shutil.copy2(ENV_EXAMPLE_PATH, PACKAGE_DIR / ".env.example")
    (PACKAGE_DIR / "README.txt").write_text(README_TEXT, encoding="utf-8")

    assert_clean_package_tree(PACKAGE_DIR)

    target_zip = output_zip or ZIP_PATH
    if target_zip.exists():
        target_zip.unlink()

    with zipfile.ZipFile(target_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in sorted(PACKAGE_DIR.rglob("*")):
            if file_path.is_file():
                arcname = Path(PACKAGE_DIR.name) / file_path.relative_to(PACKAGE_DIR)
                zf.write(file_path, arcname.as_posix())

    assert_clean_zip_archive(target_zip)
    return target_zip


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build MIRROR Windows ZIP release")
    parser.add_argument("--output", type=Path, default=None, help="Optional candidate ZIP path")
    parsed = parser.parse_args()
    out = build_windows_zip(clean=True, output_zip=parsed.output)
    size_mb = out.stat().st_size / (1024 * 1024)
    print(f"Built verified Windows release archive: {out} ({size_mb:.1f} MB)")
