@echo off
setlocal
cd /d "%~dp0"
set "PYW=%~dp0.venv\Scripts\pythonw.exe"
if not exist "%PYW%" set "PYW=pythonw.exe"
"%PYW%" -c "from interfaces.web.server import ensure_background_server; ensure_background_server('127.0.0.1', 8000)"
start "" http://127.0.0.1:8000
