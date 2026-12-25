@echo off
cd /d "D:\PycharmProjects\sean"
"D:\PycharmProjects\sean\.venv\Scripts\pythonw.exe" -c "from interfaces.web.server import ensure_background_server; ensure_background_server('127.0.0.1', 8000)"
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:8000
  exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:8000
  exit /b 0
)
start "" http://127.0.0.1:8000
