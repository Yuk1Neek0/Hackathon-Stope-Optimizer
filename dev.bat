@echo off
setlocal

set ROOT=%~dp0
set BACKEND=%ROOT%backend
set FRONTEND=%ROOT%frontend

echo ============================================================
echo   OreVista - Dev Mode
echo   Backend:  http://localhost:8000
echo   Frontend: http://localhost:5173  (use this one)
echo ============================================================
echo.

:: Check venv Python first, fall back to system Python
set PYTHON=%ROOT%python-embed\python.exe
if not exist "%PYTHON%" set PYTHON=python

:: Start backend with auto-reload
start "OreVista Backend" cmd /k "cd /d "%BACKEND%" && "%PYTHON%" -m uvicorn main:app --port 8000 --reload"

:: Start frontend dev server
start "OreVista Frontend" cmd /k "cd /d "%FRONTEND%" && npm run dev"

:: Open browser after 4 seconds
timeout /t 4 /nobreak >nul
start http://localhost:5173

endlocal
