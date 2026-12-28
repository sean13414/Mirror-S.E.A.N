# MIRROR 1.0 — S.E.A.N. Personal AI Workspace

S.E.A.N. (**Self-Evolving Adaptive Navigator**) is a local-first personal AI workspace featuring a FastAPI + SQLite backend, persistent memory, Tri-Perspective reasoning, an interactive 3D bedroom & avatar in Three.js, and an interactive Guitar & Piano Music Helper.

---

## Implemented Features & Honest Status

- **LLM Backends ([`sean_core/llm/`](sean_core/llm/)):**
  - **Google Gemini** (`SEAN_LLM_PROVIDER=gemini`) — implemented using `google-genai`. Requires your own API key in `.env`.
  - **Ollama** (`SEAN_LLM_PROVIDER=ollama`) — implemented for local or LAN Ollama instances.
  - **Groq** (`SEAN_LLM_PROVIDER=groq`) — config schema present; provider adapter is **not yet implemented**.
- **Persistent Memory & Personalization ([`sean_core/memory/`](sean_core/memory/)):**
  - SQLite persistence (`sean.db`) for conversations, rolling summaries, explicit/learned memories (FTS5 + optional hybrid embedding retrieval), structured 7-domain profile traits, context boundaries, and feedback-driven behavioral rule reflection with rollback.
- **Tri-Perspective Reasoning & Emotional Coach ([`sean_core/persona/`](sean_core/persona/), [`sean_core/emotion/`](sean_core/emotion/)):**
  - Adapts tone across casual, debugging, debate, celebrating, serious, and emotional-support contexts (`Situation → Feeling → Reason → Need`), with an independent critique pass on assumptions.
- **Interactive 3D Bedroom & Avatar ([`interfaces/web/static/avatar.js`](interfaces/web/static/avatar.js), [`scripts/generate_bedroom_blender.py`](scripts/generate_bedroom_blender.py)):**
  - Pre-baked Blender bedroom (`bedroom.glb`) + Cycles 360° panoramic environment texture (`bedroom_cycles_env.png`) rendered in real-time WebGL (`Three.js r128` PBR + PMREM IBL + soft shadows).
  - Customizable avatar appearance and custom `.glb` upload (`sean.glb` fallback bundled cleanly in `interfaces/web/static/models/sean.glb`), jaw/morph-target lip sync, grab-and-drop room physics, cloth-bending rug, soft-body bed ripples, clamped camera orbit, and live head tracking.
- **Music Helper — Guitar & Piano ([`sean_core/music/`](sean_core/music/), [`interfaces/web/static/music_helper.js`](interfaces/web/static/music_helper.js)):**
  - Interactive chord/keyboard diagrams, Web Audio guitar & piano sound synthesis, guided attempt-and-feedback coaching, SQLite progress tracking, browser microphone pitch/chord evaluation, and opt-in webcam hand-landmark coaching.
  - *Honest scope:* Audio and visual evaluators report confidence/uncertainty honestly for beginner practice rather than studio-grade polyphonic transcription. Webcam hand tracking loads MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) from CDN when internet access is available.
- **Voice Output ([`sean_core/voice/`](sean_core/voice/)):**
  - Browser Web Speech synthesis is enabled by default. Server-side **Piper TTS** (`SEAN_TTS_PROVIDER=piper`) and remote HTTP TTS (`remote`) are implemented, **experimental**, and require supplying your own `.onnx` voice model path or external TTS endpoint.
- **Desktop Pet Overlay & Standalone Static/iPad PWA ([`interfaces/desktop/pet.py`](interfaces/desktop/pet.py), [`scripts/build_ipad_bundle.py`](scripts/build_ipad_bundle.py)):**
  - Includes a transparent Windows desktop pet companion and a client-side static PWA build helper (`dist/ipad_mirror`).

---

## Quick Start — Windows Portable ZIP (`MIRROR-1.0-Windows.zip`)

No Python installation, terminal, or IDE is required for the Windows desktop build:

1. Download **`MIRROR-1.0-Windows.zip`** from the GitHub **Releases** page and extract the full folder.
2. Copy `.env.example` to **`.env`** inside the extracted folder next to `MIRROR.exe`.
3. Open `.env` in a text editor and set your API key (`SEAN_GEMINI_API_KEY=...`) or configure `SEAN_LLM_PROVIDER=ollama`.
4. Double-click **`MIRROR.exe`**. *(If Windows SmartScreen warns about an unsigned binary, choose **More info → Run anyway**.)*

In packaged builds (`SEAN_DATA_DIR=` left blank in `.env`), persistent databases (`sean.db`), logs, and uploaded custom avatars are stored outside the app folder at `%LOCALAPPDATA%\MIRROR\data`, keeping your data intact across updates.

*(Note: Automated checks verified the compiled `MIRROR.exe` server routes, cold start without `.env`, `.env` loading, port cleanup, and database upgrade persistence via `--check`; live interactive testing of physical webcam/microphone capture and cloud API calls inside the PyWebView window depends on host hardware and user API keys.)*

---

## Development Setup (From Source)

Requires **Python 3.11+**:

```powershell
python -m venv .venv
.\.venv\Scripts\activate
pip install -e ".[dev,desktop]"
copy .env.example .env
```

Add your API key (or Ollama URL) to `.env`, then run any interface:

- **Desktop App Launcher (PyWebView + embedded Uvicorn):**
  ```powershell
  python -m interfaces.desktop.mirror_launcher
  ```
- **Web Workspace (`http://127.0.0.1:8000`):**
  ```powershell
  python -m interfaces.web.server
  # or use Launch_SEAN_App.bat / Launch_SEAN_Web.bat on Windows
  ```
- **Transparent Desktop Pet Overlay (Windows):**
  ```powershell
  python -m interfaces.desktop.pet
  # or Launch_SEAN_Desktop.bat
  ```

---

## Verification & Building Releases

Run code checks and tests:

```powershell
ruff check .
pytest -v
```

Rebuild the portable Windows `--onedir` ZIP release (`dist/MIRROR-1.0-Windows.zip`):

```powershell
pip install pyinstaller
python scripts\build_windows_zip.py
```

Rebuild the static iPad/PWA bundle (`dist/ipad_mirror`):

```powershell
python scripts\build_ipad_bundle.py
```

---

## Repository Security & Privacy Notes

- Never commit `.env`, `API.txt`, `data/`, `*.db`, `*.log`, `dist/`, or `build/`.
- All release scripts enforce explicit asset allowlists and sensitive-file denylists so user databases, recordings, and API keys are never bundled.

---

## License

Licensed under the **MIT License** — see [`LICENSE`](LICENSE) for full terms (`Copyright (c) 2026 Sean`).
