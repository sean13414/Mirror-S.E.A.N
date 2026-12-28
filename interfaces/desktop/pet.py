"""Transparent always-on-top Windows desktop companion launcher for S.E.A.N."""

from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wintypes
import html
import json
import os
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any

import httpx
import uvicorn

from config.paths import get_default_log_dir
from interfaces.web.app import create_app

OVERLAY_WIDTH = 340
OVERLAY_HEIGHT = 490
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
TRANSPARENT_KEY_RGB = (0, 0, 0)
TRANSPARENT_KEY_HEX = "#000000"

_DWMWA_WINDOW_CORNER_PREFERENCE = 33
_DWMWCP_DONOTROUND = 1
_DWMWA_SYSTEMBACKDROP_TYPE = 38
_DWMSBT_NONE = 1

_SWP_NOSIZE = 0x0001
_SWP_NOZORDER = 0x0004
_SWP_NOACTIVATE = 0x0010
_SWP_ASYNCWINDOWPOS = 0x4000
_VK_LBUTTON = 0x01

_SPEECH_PS_SCRIPT = r"""
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SetOutputToDefaultAudioDevice()
$synth.add_SpeakProgress({
    param($sender, $e)
    try {
        [Console]::Out.WriteLine(('WORD ' + $e.Text))
        [Console]::Out.Flush()
    } catch {}
})
while (($line = [Console]::In.ReadLine()) -ne $null) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
        $req = $line | ConvertFrom-Json
        if ($req.action -eq 'stop') {
            $synth.SpeakAsyncCancelAll()
            continue
        }
        $synth.SpeakAsyncCancelAll()
        $rate = [Math]::Max(-6, [Math]::Min(6, [int]$req.rate))
        $synth.Rate = $rate
        if (-not [string]::IsNullOrWhiteSpace($req.ssml)) {
            try {
                $synth.SpeakSsml([string]$req.ssml)
            } catch {
                if (-not [string]::IsNullOrWhiteSpace($req.text)) {
                    $synth.Speak([string]$req.text)
                }
            }
        } elseif (-not [string]::IsNullOrWhiteSpace($req.text)) {
            $synth.Speak([string]$req.text)
        }
        [Console]::Out.WriteLine('DONE')
        [Console]::Out.Flush()
    } catch {
        [Console]::Out.WriteLine('ERR')
        [Console]::Out.Flush()
    }
}
"""


class _NativeSpeechWorker:
    """Persistent hidden PowerShell Windows SAPI worker (works in Edge WebView2)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        self._on_done: Any | None = None
        self._on_word: Any | None = None
        self._reader_thread: threading.Thread | None = None

    def set_done_callback(self, callback: Any) -> None:
        self._on_done = callback

    def set_word_callback(self, callback: Any) -> None:
        self._on_word = callback

    def _ensure_started(self) -> subprocess.Popen[str] | None:
        if sys.platform != "win32":
            return None
        if self._proc is not None and self._proc.poll() is None:
            return self._proc
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        try:
            self._proc = subprocess.Popen(
                [
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    _SPEECH_PS_SCRIPT,
                ],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                encoding="utf-8",
                creationflags=creationflags,
            )
            self._reader_thread = threading.Thread(
                target=self._read_loop,
                args=(self._proc,),
                name="sean-sapi-reader",
                daemon=True,
            )
            self._reader_thread.start()
        except OSError:
            self._proc = None
        return self._proc

    def _read_loop(self, proc: subprocess.Popen[str]) -> None:
        if proc.stdout is None:
            return
        for raw_line in proc.stdout:
            line = raw_line.strip()
            if line.startswith("WORD ") and self._on_word is not None:
                try:
                    self._on_word(line[5:].strip())
                except Exception:
                    pass
            elif line in {"DONE", "ERR"} and self._on_done is not None:
                try:
                    self._on_done()
                except Exception:
                    pass

    def speak(self, text: str, *, rate: float = 1.0, pitch: float = 1.0) -> bool:
        cleaned = text.strip()
        if not cleaned:
            return False
        sapi_rate = max(-6, min(6, int(round((rate - 1.0) * 10))))
        pitch_pct = max(-35, min(45, int(round((pitch - 1.0) * 80))))
        escaped = html.escape(cleaned)
        ssml = (
            '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">'
            f'<prosody pitch="{pitch_pct:+d}%">{escaped}</prosody>'
            "</speak>"
        )
        with self._lock:
            proc = self._ensure_started()
            if proc is None or proc.stdin is None:
                return False
            try:
                payload = json.dumps(
                    {
                        "action": "speak",
                        "text": cleaned,
                        "rate": sapi_rate,
                        "ssml": ssml,
                    }
                )
                proc.stdin.write(payload + "\n")
                proc.stdin.flush()
                return True
            except OSError:
                return False

    def stop(self) -> None:
        with self._lock:
            if self._proc is None or self._proc.poll() is not None or self._proc.stdin is None:
                return
            try:
                self._proc.stdin.write('{"action":"stop"}\n')
                self._proc.stdin.flush()
            except OSError:
                pass

    def close(self) -> None:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                try:
                    self._proc.terminate()
                except OSError:
                    pass
            self._proc = None


class DesktopPetBridge:
    """JavaScript-to-Python bridge controlling the frameless overlay window."""

    def __init__(
        self,
        *,
        base_url: str,
        screen_width: int = 1366,
        screen_height: int = 768,
        enable_native_speech: bool = True,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._screen_width = max(OVERLAY_WIDTH, int(screen_width))
        self._screen_height = max(OVERLAY_HEIGHT, int(screen_height))
        self._window: Any | None = None
        self._drag_origin_cursor: tuple[int, int] | None = None
        self._drag_origin_win_phys: tuple[int, int] | None = None
        self._drag_moved = False
        self._speech = _NativeSpeechWorker() if enable_native_speech else None
        if self._speech is not None:
            self._speech.set_done_callback(self._notify_speech_finished)
            self._speech.set_word_callback(self._notify_speech_word)

    def bind_window(self, window: Any) -> None:
        self._window = window

    def _get_native_form(self) -> Any | None:
        if self._window is None:
            return None
        native = getattr(self._window, "native", None)
        if native is not None:
            return native
        try:
            from webview.platforms.winforms import BrowserView

            return BrowserView.instances.get(getattr(self._window, "uid", None))
        except Exception:
            return None

    def _notify_speech_word(self, word: str) -> None:
        if self._window is None or not word:
            return
        try:
            self._window.evaluate_js(
                f"window.seanAvatar?.notifyWordSpoken?.({json.dumps(word)})"
            )
        except Exception:
            pass

    def _notify_speech_finished(self) -> None:
        if self._window is None:
            return
        try:
            self._window.evaluate_js(
                "window.seanAvatar?.endSpeechSession?.() || window.seanAvatar?.setState('idle')"
            )
        except Exception:
            pass

    def get_screen_bounds(self) -> dict[str, int]:
        return {"width": self._screen_width, "height": self._screen_height}

    def move_to(self, x: int | float, y: int | float) -> None:
        if self._window is None:
            return
        clamped_x = max(0, min(self._screen_width - OVERLAY_WIDTH, int(round(x))))
        clamped_y = max(0, min(self._screen_height - OVERLAY_HEIGHT, int(round(y))))
        form = self._get_native_form()
        if sys.platform == "win32" and form is not None:
            scale = float(getattr(form, "_scale", 1.0) or 1.0)
            hwnd = form.Handle.ToInt32()
            ctypes.windll.user32.SetWindowPos(
                hwnd,
                0,
                int(round(clamped_x * scale)),
                int(round(clamped_y * scale)),
                0,
                0,
                _SWP_NOSIZE | _SWP_NOZORDER | _SWP_NOACTIVATE | _SWP_ASYNCWINDOWPOS,
            )
            return
        self._window.move(clamped_x, clamped_y)

    def focus_window(self) -> bool:
        """Activate the WinForms host and focus Edge WebView2 so typing works."""
        form = self._get_native_form()
        if form is None:
            return False
        try:
            from System import Action

            def _focus() -> None:
                hwnd = form.Handle.ToInt32()
                if sys.platform == "win32":
                    u32 = ctypes.windll.user32
                    k32 = ctypes.windll.kernel32
                    fg = u32.GetForegroundWindow()
                    if fg != hwnd:
                        fg_tid = u32.GetWindowThreadProcessId(fg, None) if fg else 0
                        cur_tid = k32.GetCurrentThreadId()
                        attached = False
                        if fg_tid and fg_tid != cur_tid:
                            attached = bool(u32.AttachThreadInput(fg_tid, cur_tid, True))
                        try:
                            u32.BringWindowToTop(hwnd)
                            u32.SetForegroundWindow(hwnd)
                            form.Activate()
                        finally:
                            if attached:
                                u32.AttachThreadInput(fg_tid, cur_tid, False)
                    else:
                        form.Activate()
                else:
                    form.Activate()

                webview_ctrl = getattr(form, "webview", None)
                if webview_ctrl is not None and not bool(
                    getattr(webview_ctrl, "ContainsFocus", False)
                ):
                    webview_ctrl.Select()
                    webview_ctrl.Focus()
                    if sys.platform == "win32":
                        ctypes.windll.user32.SetFocus(webview_ctrl.Handle.ToInt32())

            if getattr(form, "InvokeRequired", False):
                form.Invoke(Action(_focus))
            else:
                _focus()
            return True
        except Exception:
            return False

    def begin_drag(self) -> bool:
        """Capture physical cursor + window coordinates when user grabs S.E.A.N."""
        form = self._get_native_form()
        if sys.platform != "win32" or form is None:
            return False
        pt = wintypes.POINT()
        if not ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
            return False
        rect = wintypes.RECT()
        hwnd = form.Handle.ToInt32()
        if ctypes.windll.user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            win_xy = (rect.left, rect.top)
        else:
            win_xy = (int(form.Location.X), int(form.Location.Y))
        self._drag_origin_cursor = (pt.x, pt.y)
        self._drag_origin_win_phys = win_xy
        self._drag_moved = False
        return True

    def step_drag(self) -> dict[str, Any]:
        """Update window position directly from Win32 cursor coordinates while dragging."""
        form = self._get_native_form()
        if (
            sys.platform != "win32"
            or form is None
            or self._drag_origin_cursor is None
            or self._drag_origin_win_phys is None
        ):
            return {"active": False, "moved": False}

        primary_vk = 0x02 if ctypes.windll.user32.GetSystemMetrics(23) else _VK_LBUTTON
        button_down = bool(ctypes.windll.user32.GetAsyncKeyState(primary_vk) & 0x8000)
        pt = wintypes.POINT()
        if not ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
            return {"active": button_down, "moved": self._drag_moved}

        dx = pt.x - self._drag_origin_cursor[0]
        dy = pt.y - self._drag_origin_cursor[1]
        if abs(dx) >= 6 or abs(dy) >= 6:
            self._drag_moved = True

        scale = float(getattr(form, "_scale", 1.0) or 1.0)
        if not self._drag_moved:
            return {
                "active": button_down,
                "moved": False,
                "x": round(self._drag_origin_win_phys[0] / scale),
                "y": round(self._drag_origin_win_phys[1] / scale),
            }

        max_x_phys = int(round((self._screen_width - OVERLAY_WIDTH) * scale))
        max_y_phys = int(round((self._screen_height - OVERLAY_HEIGHT) * scale))
        new_x = max(0, min(max_x_phys, self._drag_origin_win_phys[0] + dx))
        new_y = max(0, min(max_y_phys, self._drag_origin_win_phys[1] + dy))
        hwnd = form.Handle.ToInt32()
        ctypes.windll.user32.SetWindowPos(
            hwnd,
            0,
            new_x,
            new_y,
            0,
            0,
            _SWP_NOSIZE | _SWP_NOZORDER | _SWP_NOACTIVATE | _SWP_ASYNCWINDOWPOS,
        )
        return {
            "active": button_down,
            "moved": True,
            "x": round(new_x / scale),
            "y": round(new_y / scale),
        }

    def end_drag(self) -> None:
        self._drag_origin_cursor = None
        self._drag_origin_win_phys = None
        self._drag_moved = False

    def speak(self, text: str, rate: float = 1.0, pitch: float = 1.0) -> bool:
        if self._speech is None:
            return False
        started = self._speech.speak(str(text), rate=float(rate), pitch=float(pitch))
        if started and self._window is not None:
            try:
                self._window.evaluate_js("window.seanAvatar?.setState('talking')")
            except Exception:
                pass
        return started

    def stop_speaking(self) -> None:
        if self._speech is not None:
            self._speech.stop()
        self._notify_speech_finished()

    def open_chat(self) -> bool:
        url = f"{self._base_url}/"
        if sys.platform == "win32":
            try:
                os.startfile(url)
                return True
            except OSError:
                pass
        return bool(webbrowser.open(url, new=2))

    def quit_pet(self) -> None:
        if self._speech is not None:
            self._speech.close()
        if self._window is not None:
            self._window.destroy()


def is_server_running(base_url: str, *, timeout: float = 0.8) -> bool:
    """Return True if a S.E.A.N. FastAPI instance is already responding."""
    try:
        res = httpx.get(f"{base_url.rstrip('/')}/api/health", timeout=timeout)
        return res.status_code == 200
    except httpx.HTTPError:
        return False


def _ensure_windowed_stdio() -> None:
    """Redirect None stdout/stderr under pythonw.exe so uvicorn never crashes."""
    if sys.stdout is not None and sys.stderr is not None:
        return
    log_dir = get_default_log_dir()
    log_dir.mkdir(parents=True, exist_ok=True)
    log_stream = (log_dir / "desktop_pet.log").open("a", encoding="utf-8", buffering=1)
    if sys.stdout is None:
        sys.stdout = log_stream
    if sys.stderr is None:
        sys.stderr = log_stream


def _start_embedded_server(host: str, port: int) -> uvicorn.Server:
    _ensure_windowed_stdio()
    config = uvicorn.Config(
        create_app(),
        host=host,
        port=port,
        log_level="warning",
        log_config=None,
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, name="sean-embedded-web", daemon=True)
    thread.start()

    base_url = f"http://{host}:{port}"
    deadline = time.monotonic() + 10.0
    while time.monotonic() < deadline:
        if is_server_running(base_url, timeout=0.4):
            return server
        time.sleep(0.15)
    raise RuntimeError(f"S.E.A.N. backend failed to start on {base_url} within 10s.")


class _DwmMargins(ctypes.Structure):
    _fields_ = [
        ("cxLeftWidth", ctypes.c_int),
        ("cxRightWidth", ctypes.c_int),
        ("cyTopHeight", ctypes.c_int),
        ("cyBottomHeight", ctypes.c_int),
    ]


def apply_winforms_transparency(window: Any) -> bool:
    """Use DWM glass composition (without TransparencyKey) so WebView2 stays clickable."""
    try:
        import System.Drawing as Drawing
        from System import Action
        from webview.platforms.winforms import BrowserView
    except Exception:
        return False

    form = BrowserView.instances.get(getattr(window, "uid", None))
    if form is None:
        return False

    def _apply() -> None:
        form.BackColor = Drawing.Color.Black
        form.TransparencyKey = Drawing.Color.Empty
        form.AllowTransparency = False
        icon_path = (
            Path(__file__).resolve().parents[1] / "web" / "static" / "icons" / "sean_desktop.ico"
        )
        if icon_path.exists():
            try:
                form.Icon = Drawing.Icon(str(icon_path))
            except Exception:
                pass

        webview_ctrl = getattr(form, "webview", None)
        if webview_ctrl is not None:
            webview_ctrl.DefaultBackgroundColor = Drawing.Color.Transparent

        if sys.platform == "win32":
            hwnd = form.Handle.ToInt32()
            dwm = ctypes.windll.dwmapi
            backdrop = ctypes.c_int(_DWMSBT_NONE)
            dwm.DwmSetWindowAttribute(
                hwnd,
                _DWMWA_SYSTEMBACKDROP_TYPE,
                ctypes.byref(backdrop),
                ctypes.sizeof(backdrop),
            )
            corner = ctypes.c_int(_DWMWCP_DONOTROUND)
            dwm.DwmSetWindowAttribute(
                hwnd,
                _DWMWA_WINDOW_CORNER_PREFERENCE,
                ctypes.byref(corner),
                ctypes.sizeof(corner),
            )
            margins = _DwmMargins(-1, -1, -1, -1)
            dwm.DwmExtendFrameIntoClientArea(hwnd, ctypes.byref(margins))

    if getattr(form, "InvokeRequired", False):
        form.Invoke(Action(_apply))
    else:
        _apply()
    return True


def launch_desktop_pet(*, host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> None:
    """Launch S.E.A.N. as a transparent always-on-top desktop companion window."""
    _ensure_windowed_stdio()
    os.environ.setdefault("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "0")
    try:
        import webview
    except ImportError as exc:
        raise RuntimeError(
            "Desktop companion requires `pywebview`. Install it with: pip install pywebview"
        ) from exc

    base_url = f"http://{host}:{port}"
    embedded_server: uvicorn.Server | None = None
    if not is_server_running(base_url):
        embedded_server = _start_embedded_server(host, port)

    screens = getattr(webview, "screens", [])
    screen_w = int(screens[0].width) if screens else 1366
    # Reserve space for the Windows taskbar so S.E.A.N. walks above it cleanly
    screen_h = max(OVERLAY_HEIGHT + 40, (int(screens[0].height) - 48) if screens else 720)

    bridge = DesktopPetBridge(
        base_url=base_url,
        screen_width=screen_w,
        screen_height=screen_h,
    )
    start_x = max(24, min(screen_w - OVERLAY_WIDTH - 40, 260))
    start_y = max(0, screen_h - OVERLAY_HEIGHT)

    window = webview.create_window(
        "S.E.A.N.",
        f"{base_url}/avatar-overlay",
        js_api=bridge,
        width=OVERLAY_WIDTH,
        height=OVERLAY_HEIGHT,
        x=start_x,
        y=start_y,
        resizable=False,
        frameless=True,
        easy_drag=False,
        shadow=False,
        on_top=True,
        transparent=True,
        text_select=True,
        background_color=TRANSPARENT_KEY_HEX,
    )
    bridge.bind_window(window)

    def _on_ready_event() -> None:
        apply_winforms_transparency(window)

    window.events.before_show += _on_ready_event
    window.events.shown += _on_ready_event

    try:
        webview.start(private_mode=True)
    finally:
        bridge.quit_pet()
        if embedded_server is not None:
            embedded_server.should_exit = True


def main() -> None:
    parser = argparse.ArgumentParser(description="Run S.E.A.N. Desktop Companion Overlay")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    launch_desktop_pet(host=args.host, port=args.port)


if __name__ == "__main__":
    main()
