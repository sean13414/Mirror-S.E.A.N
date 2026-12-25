@echo off
cd /d "D:\PycharmProjects\sean"
"D:\PycharmProjects\sean\.venv\Scripts\pythonw.exe" -c "from interfaces.web.server import ensure_background_server; ensure_background_server('127.0.0.1', 8000)"
start "" http://127.0.0.1:8000
