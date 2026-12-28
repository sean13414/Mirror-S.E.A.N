"""Silent single-instance background web server runner for S.E.A.N. MIRROR 1.0."""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

import httpx
import uvicorn

from config.paths import get_default_log_dir
from interfaces.web.app import create_app

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000


def ensure_windowed_stdio(log_name: str = "web_server.log") -> None:
    """Redirect None stdout/stderr under pythonw.exe so uvicorn never crashes."""
    if sys.stdout is not None and sys.stderr is not None:
        return
    log_dir = get_default_log_dir()
    log_dir.mkdir(parents=True, exist_ok=True)
    stream = (log_dir / log_name).open("a", encoding="utf-8", buffering=1)
    if sys.stdout is None:
        sys.stdout = stream
    if sys.stderr is None:
        sys.stderr = stream


def is_server_running(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    timeout: float = 0.8,
) -> bool:
    """Return True when the local S.E.A.N. FastAPI server responds healthy."""
    try:
        res = httpx.get(f"http://{host}:{port}/api/health", timeout=timeout)
        return res.status_code == 200
    except httpx.HTTPError:
        return False


def ensure_background_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    wait_seconds: float = 25.0,
) -> bool:
    """Start the detached silent server if not already listening on host:port."""
    if is_server_running(host, port):
        return True

    exe = Path(sys.executable)
    if sys.platform == "win32" and exe.name.lower() == "python.exe":
        pythonw = exe.with_name("pythonw.exe")
        if pythonw.exists():
            exe = pythonw

    flags = 0
    if sys.platform == "win32":
        flags = (
            getattr(subprocess, "CREATE_NO_WINDOW", 0)
            | getattr(subprocess, "DETACHED_PROCESS", 0)
            | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        )

    subprocess.Popen(
        [str(exe), "-m", "interfaces.web.server", "--host", host, "--port", str(port)],
        cwd=str(Path(__file__).resolve().parents[2]),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=flags,
        close_fds=True,
    )

    deadline = time.monotonic() + max(1.0, float(wait_seconds))
    while time.monotonic() < deadline:
        if is_server_running(host, port, timeout=0.4):
            return True
        time.sleep(0.15)
    return False


def run_server(host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> None:
    """Run S.E.A.N. web server cleanly if not already bound on host:port."""
    ensure_windowed_stdio()
    if is_server_running(host, port):
        return
    uvicorn.run(
        create_app(),
        host=host,
        port=port,
        log_level="warning",
        log_config=None,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Run S.E.A.N. background web server")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    run_server(host=args.host, port=args.port)


if __name__ == "__main__":
    main()
