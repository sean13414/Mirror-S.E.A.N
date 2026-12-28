# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller --onedir specification for MIRROR 1.0 Windows Desktop Release."""

from __future__ import annotations

from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules

PROJECT_ROOT = Path(SPECPATH).resolve()

hidden_imports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "webview.platforms.edgechromium",
    "webview.platforms.winforms",
    "clr",
    "pythonnet",
    "google.genai",
    "pydantic_settings",
]
hidden_imports += collect_submodules("sean_core")
hidden_imports += collect_submodules("config")
hidden_imports += collect_submodules("interfaces")

binaries = []
datas = [
    # Explicit read-only allowlist of bundled static frontend & 3D/audio assets (NO data/, NO .env)
    (str(PROJECT_ROOT / "interfaces" / "web" / "static"), "interfaces/web/static"),
]

for pkg_name in ("webview", "clr_loader", "pythonnet", "onnxruntime", "piper", "certifi"):
    try:
        pkg_datas, pkg_bins, pkg_hidden = collect_all(pkg_name)
        datas += pkg_datas
        binaries += pkg_bins
        hidden_imports += pkg_hidden
    except Exception:
        pass

block_cipher = None

a = Analysis(
    [str(PROJECT_ROOT / "interfaces" / "desktop" / "mirror_launcher.py")],
    pathex=[str(PROJECT_ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=sorted(set(hidden_imports)),
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "pytest",
        "_pytest",
        "ruff",
        "tkinter",
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="MIRROR",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(PROJECT_ROOT / "interfaces" / "web" / "static" / "icons" / "mirror_web.ico"),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="MIRROR-1.0-Windows",
)
