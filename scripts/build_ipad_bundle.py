r"""Build a self-contained static MIRROR bundle for iPad / GitHub Pages / Cloudflare Pages.

Usage:
    .\.venv\Scripts\python.exe scripts\build_ipad_bundle.py
"""

from __future__ import annotations

import shutil
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
STATIC_SRC = PROJECT_ROOT / "interfaces" / "web" / "static"
BUNDLED_GLB_SRC = STATIC_SRC / "models" / "sean.glb"
DATA_GLB_SRC = PROJECT_ROOT / "data" / "avatar" / "sean.glb"
OUT_DIR = PROJECT_ROOT / "dist" / "ipad_mirror"


def build_ipad_bundle(out_dir: Path = OUT_DIR) -> Path:
    """Assemble clean static MIRROR files without copying .env or SQLite data."""
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    static_out = out_dir / "static"
    shutil.copytree(
        STATIC_SRC,
        static_out,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "overlay.html"),
    )

    glb_src = BUNDLED_GLB_SRC if BUNDLED_GLB_SRC.exists() else DATA_GLB_SRC
    if glb_src.exists() and glb_src.is_file():
        models_dir = static_out / "models"
        models_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(glb_src, models_dir / "sean.glb")

    index_src = (STATIC_SRC / "index.html").read_text(encoding="utf-8")
    standalone_html = (
        index_src.replace('"/static/', '"./static/')
        .replace("'/static/", "'./static/")
        .replace('href="./static/manifest.webmanifest"', 'href="./manifest.webmanifest"')
    )
    standalone_html = standalone_html.replace(
        '<script src="./static/standalone_api.js',
        '<script>window.__MIRROR_STANDALONE__ = true;</script>\n'
        '  <script src="./static/standalone_api.js',
    )
    (out_dir / "index.html").write_text(standalone_html, encoding="utf-8")
    # Place sw.js and manifest.webmanifest at bundle root so scope covers ./ and ./static/*
    for root_file in ("sw.js", "manifest.webmanifest"):
        src_file = static_out / root_file
        if src_file.exists():
            shutil.move(str(src_file), str(out_dir / root_file))

    # Remove duplicate index.html from static_out to keep bundle tidy
    dup_index = static_out / "index.html"
    if dup_index.exists():
        dup_index.unlink()

    return out_dir


if __name__ == "__main__":
    result = build_ipad_bundle()
    print(f"Built standalone iPad/static bundle at: {result}")
