@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista - Stope Shape Optimizer
echo ============================================================
echo.

set "ROOT=%~dp0"
set "PYTHON=%ROOT%python-embed\python.exe"
set "BACKEND=%ROOT%backend"
set "PORT=8000"
set "URL=http://localhost:%PORT%"

:: ── Check setup has been run ─────────────────────────────────────────────────
if not exist "%PYTHON%" (
    echo  ERROR: Python runtime not found.
    echo  Please run setup.bat first.
    echo.
    pause & exit /b 1
)

:: ── Copy block model CSV if missing ─────────────────────────────────────────
set "CSV=%ROOT%data\Hackathon 2026 - Block Model.csv"
if not exist "%CSV%" (
    if exist "%ROOT%..\Hackathon 2026 - Block Model.csv" (
        copy "%ROOT%..\Hackathon 2026 - Block Model.csv" "%CSV%" >nul
        echo  Block model CSV copied.
    )
)

:: ── Launch ───────────────────────────────────────────────────────────────────
echo  Starting OreVista at %URL%
echo  Opening browser in 3 seconds...
echo  (Keep this window open while the app is running)
echo  (Press Ctrl+C to stop)
echo.

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start %URL%"

cd /d "%BACKEND%"
"%PYTHON%" -m uvicorn main:app --host 0.0.0.0 --port %PORT%

endlocal
