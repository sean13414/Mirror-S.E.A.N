"""MIRROR 1.0 Desktop Launcher (entrypoint for ``MIRROR.exe``).

Starts FastAPI/Uvicorn strictly on ``127.0.0.1`` inside an isolated daemon thread,
opens the MIRROR 1.0 workspace in a native Edge WebView2 window via PyWebView,
enforces single-instance locking on Windows, and tears down cleanly on close.
"""

from __future__ import annotations

import argparse
import ctypes
import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

import httpx
import uvicorn

from config.paths import (
    get_app_dir,
    get_bundle_dir,
    get_default_data_dir,
    get_default_log_dir,
    get_static_dir,
    is_frozen,
)
from config.settings import Settings, get_settings
from interfaces.web.app import create_app

LOOPBACK_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
WINDOW_TITLE = "MIRROR 1.0 — S.E.A.N. Personal AI Workspace"
_MUTEX_NAME = "Local\\MIRROR_1_0_SingleInstance_Mutex"
_ERROR_ALREADY_EXISTS = 183


class LauncherStartupError(RuntimeError):
    """Raised when the embedded backend fails to start cleanly."""


def ensure_launcher_stdio(log_dir: Path | None = None) -> Path:
    """Ensure windowed GUI launches have valid stdout/stderr streams and log path."""
    target_dir = log_dir or get_default_log_dir()
    target_dir.mkdir(parents=True, exist_ok=True)
    log_path = target_dir / "mirror_launcher.log"
    if sys.stdout is None or sys.stderr is None:
        stream = log_path.open("a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = stream
        if sys.stderr is None:
            sys.stderr = stream
    return log_path


def _show_error_dialog(title: str, message: str) -> None:
    """Display a native Windows error popup cleanly without crashing."""
    if sys.platform == "win32":
        try:
            ctypes.windll.user32.MessageBoxW(None, message, title, 0x10)
            return
        except Exception:
            pass
    print(f"[{title}] {message}", file=sys.stderr)


def _focus_existing_window() -> bool:
    """Bring an already-running MIRROR 1.0 window to the foreground if found."""
    if sys.platform != "win32":
        return False
    try:
        hwnd = ctypes.windll.user32.FindWindowW(None, WINDOW_TITLE)
        if hwnd:
            ctypes.windll.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
            ctypes.windll.user32.SetForegroundWindow(hwnd)
            return True
    except Exception:
        pass
    return False


class SingleInstanceGuard:
    """Process-lifetime Windows named mutex preventing accidental duplicate launches."""

    def __init__(self, mutex_name: str = _MUTEX_NAME) -> None:
        self._mutex_name = mutex_name
        self._handle: int | None = None

    def acquire(self) -> bool:
        """Return True if this process owns the lock, False if another instance runs."""
        if sys.platform != "win32":
            return True
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.CreateMutexW(None, False, self._mutex_name)
        if not handle:
            return True
        last_err = kernel32.GetLastError()
        if last_err == _ERROR_ALREADY_EXISTS:
            kernel32.CloseHandle(handle)
            return False
        self._handle = int(handle)
        return True

    def release(self) -> None:
        """Release the Windows named mutex cleanly."""
        if sys.platform == "win32" and self._handle:
            try:
                ctypes.windll.kernel32.CloseHandle(self._handle)
            except Exception:
                pass
            self._handle = None


def pick_available_port(preferred_port: int = DEFAULT_PORT, host: str = LOOPBACK_HOST) -> int:
    """Return ``preferred_port`` when free on loopback, else an OS-assigned free port."""
    for candidate in (preferred_port, 0):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if sys.platform == "win32" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            sock.bind((host, candidate))
            return int(sock.getsockname()[1])
        except OSError:
            if candidate == 0:
                raise
        finally:
            sock.close()
    raise LauncherStartupError("Could not bind any local loopback port for MIRROR backend.")


class EmbeddedMirrorServer:
    """Manage in-process FastAPI + Uvicorn lifecycle on ``127.0.0.1``."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        host: str = LOOPBACK_HOST,
        preferred_port: int = DEFAULT_PORT,
    ) -> None:
        self.settings = settings or get_settings()
        self.host = host
        self.port = pick_available_port(preferred_port=preferred_port, host=host)
        self.base_url = f"http://{self.host}:{self.port}"
        self._app = create_app(settings=self.settings)
        self._config = uvicorn.Config(
            self._app,
            host=self.host,
            port=self.port,
            log_level="warning",
            log_config=None,
        )
        self._server = uvicorn.Server(self._config)
        # Uvicorn signal handlers fail inside non-main threads; launcher controls shutdown.
        self._server.install_signal_handlers = lambda: None  # type: ignore[method-assign]
        self._thread: threading.Thread | None = None
        self._startup_error: BaseException | None = None

    def _run_server(self) -> None:
        try:
            self._server.run()
        except BaseException as exc:  # noqa: BLE001
            self._startup_error = exc

    def start(self, wait_seconds: float = 20.0) -> str:
        """Start Uvicorn in background thread and wait until ``/api/health`` responds."""
        if self._thread is not None and self._thread.is_alive():
            return self.base_url
        self._startup_error = None
        self._thread = threading.Thread(
            target=self._run_server,
            name="mirror-uvicorn",
            daemon=True,
        )
        self._thread.start()

        deadline = time.monotonic() + max(2.0, float(wait_seconds))
        health_url = f"{self.base_url}/api/health"
        while time.monotonic() < deadline:
            if self._startup_error is not None:
                raise LauncherStartupError(
                    f"MIRROR backend crashed at startup: {self._startup_error}"
                ) from self._startup_error
            if not self._thread.is_alive():
                raise LauncherStartupError("MIRROR backend exited unexpectedly during startup.")
            try:
                res = httpx.get(health_url, timeout=0.5)
                if res.status_code == 200:
                    return self.base_url
            except httpx.HTTPError:
                pass
            time.sleep(0.1)

        self.stop()
        raise LauncherStartupError(
            f"MIRROR backend did not become ready at {health_url} within {wait_seconds:.0f}s."
        )

    def stop(self, timeout_seconds: float = 5.0) -> None:
        """Signal Uvicorn to shut down gracefully and join the thread."""
        self._server.should_exit = True
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=max(0.5, float(timeout_seconds)))


def run_self_check(base_url: str) -> dict[str, object]:
    """Verify live loopback endpoints for automated packaged smoke tests."""
    health = httpx.get(f"{base_url}/api/health", timeout=5.0)
    index = httpx.get(f"{base_url}/", timeout=5.0)
    avatar_status = httpx.get(f"{base_url}/api/avatar/status", timeout=5.0)
    if health.status_code != 200 or index.status_code != 200 or avatar_status.status_code != 200:
        raise LauncherStartupError(
            f"Self-check failed: health={health.status_code} "
            f"index={index.status_code} avatar={avatar_status.status_code}"
        )
    return {
        "health": health.json(),
        "avatar_status": avatar_status.json(),
        "index_bytes": len(index.content),
    }


def unblock_bundle_zone_identifiers(target_root: Path | None = None) -> int:
    """Remove Windows Mark-of-the-Web ``:Zone.Identifier`` ADS from bundled binaries.

    When users extract an internet-downloaded ZIP with Windows Explorer, files carry
    ``ZoneId=3``. .NET Framework's ``ICLRRuntimeHost::ExecuteInDefaultAppDomain`` refuses
    to resolve ``Python.Runtime.Loader.Initialize`` from assemblies carrying ``ZoneId=3``.
    Clearing ``:Zone.Identifier`` inside the extracted runtime tree fixes startup cleanly.
    """
    if sys.platform != "win32":
        return 0
    root = target_root or get_bundle_dir()
    if not root.exists():
        return 0

    removed = 0
    scan_dirs: list[Path] = []
    if target_root is not None:
        scan_dirs.append(root)
    else:
        for sub in ("pythonnet", "clr_loader", "webview"):
            candidate = root / sub
            if candidate.is_dir():
                scan_dirs.append(candidate)
        if not scan_dirs:
            scan_dirs.append(root)

    delete_file = ctypes.windll.kernel32.DeleteFileW
    binary_exts = {".dll", ".pyd", ".exe", ".winmd"}

    for base in scan_dirs:
        for item in base.rglob("*"):
            if item.is_file() and item.suffix.lower() in binary_exts:
                if delete_file(f"{item}:Zone.Identifier"):
                    removed += 1

    app_exe = get_app_dir() / "MIRROR.exe"
    if target_root is None and app_exe.is_file():
        if delete_file(f"{app_exe}:Zone.Identifier"):
            removed += 1
    return removed


def _find_msedge_executable() -> Path | None:
    """Locate Microsoft Edge for fallback ``--app`` window hosting if PyWebView fails."""
    candidates = [
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
        / "Microsoft"
        / "Edge"
        / "Application"
        / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Microsoft"
        / "Edge"
        / "Application"
        / "msedge.exe",
        Path(os.environ.get("LOCALAPPDATA", ""))
        / "Microsoft"
        / "Edge"
        / "Application"
        / "msedge.exe",
    ]
    for path in candidates:
        if path.is_file():
            return path
    return None


def _open_edge_app_fallback(url: str, data_dir: Path) -> bool:
    """Open MIRROR in an isolated Edge ``--app`` window and wait cleanly until closed."""
    edge_exe = _find_msedge_executable()
    if edge_exe is None:
        return webbrowser.open(url)
    edge_profile = data_dir / "edge_app"
    edge_profile.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(
        [
            str(edge_exe),
            f"--app={url}",
            f"--user-data-dir={edge_profile}",
            "--no-first-run",
        ]
    )
    proc.wait()
    return True


def _open_desktop_window(url: str, data_dir: Path, icon_path: Path) -> None:
    """Open MIRROR 1.0 workspace in a native PyWebView (WebView2) window."""
    if is_frozen():
        unblock_bundle_zone_identifiers()

    try:
        import webview

        webview_storage = data_dir / "webview"
        webview_storage.mkdir(parents=True, exist_ok=True)
        webview.create_window(
            WINDOW_TITLE,
            url=url,
            width=1280,
            height=820,
            min_size=(900, 620),
            background_color="#121513",
            text_select=True,
        )
        start_kwargs: dict[str, object] = {
            "private_mode": False,
            "storage_path": str(webview_storage),
        }
        if icon_path.is_file():
            start_kwargs["icon"] = str(icon_path)
        webview.start(**start_kwargs)
    except Exception as exc:  # noqa: BLE001
        print(
            f"PyWebView window unavailable ({exc}); launching Edge app fallback.",
            file=sys.stderr,
            flush=True,
        )
        if not _open_edge_app_fallback(url, data_dir):
            raise


def verify_webview_runtime() -> str:
    """Initialize Python.NET & PyWebView platform layer without blocking UI loop."""
    if is_frozen():
        unblock_bundle_zone_identifiers()
    import clr
    import pythonnet
    import webview

    clr.AddReference("System.Windows.Forms")
    info = pythonnet.get_runtime_info()
    return f"webview={webview.__name__} runtime={info.kind if info else 'ok'}"


def main(argv: list[str] | None = None) -> int:
    """CLI / Windows GUI entrypoint for ``MIRROR.exe``."""
    parser = argparse.ArgumentParser(description="Launch MIRROR 1.0 Desktop Workspace")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Start backend, verify health/UI/avatar routes, shut down, and exit.",
    )
    parser.add_argument(
        "--check-webview",
        action="store_true",
        help="Also verify Python.NET / PyWebView assembly initialization (clears ZoneId=3).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help="Preferred loopback port (automatically falls back to a free port if busy).",
    )
    args = parser.parse_args(argv)

    log_dir = get_default_log_dir()
    log_path = ensure_launcher_stdio(log_dir)

    guard = SingleInstanceGuard()
    if not args.check and not guard.acquire():
        if not _focus_existing_window():
            _show_error_dialog(
                "MIRROR 1.0",
                "MIRROR is already running in another window.",
            )
        return 0

    server: EmbeddedMirrorServer | None = None
    try:
        settings = get_settings()
        settings.ensure_data_dir()
        server = EmbeddedMirrorServer(settings=settings, preferred_port=args.port)
        url = server.start()

        if args.check:
            report = run_self_check(url)
            webview_status = verify_webview_runtime() if args.check_webview else "skipped"
            print(f"MIRROR_SELF_CHECK_OK {url} webview={webview_status} {report}", flush=True)
            return 0

        icon_path = get_static_dir() / "icons" / "mirror_web.ico"
        _open_desktop_window(url, get_default_data_dir(), icon_path)
        return 0
    except Exception as exc:  # noqa: BLE001
        detail = (
            f"MIRROR 1.0 could not start cleanly.\n\nError: {exc}\n\n"
            f"Diagnostics log: {log_path}"
        )
        print(detail, file=sys.stderr, flush=True)
        if not args.check:
            _show_error_dialog("MIRROR 1.0 Startup Error", detail)
        return 1
    finally:
        if server is not None:
            server.stop()
        guard.release()


if __name__ == "__main__":
    raise SystemExit(main())
