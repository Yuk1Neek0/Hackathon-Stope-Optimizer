@echo off
setlocal

echo ============================================================
echo   OreVista - Stope Shape Optimizer
echo ============================================================
echo.

set ROOT=%~dp0
set PYTHON=%ROOT%python-embed\python.exe
set BACKEND=%ROOT%backend
set PORT=8000
set HOSTS_FILE=C:\Windows\System32\drivers\etc\hosts
findstr /C:"orevista.local" "%HOSTS_FILE%" >nul 2>&1
if not errorlevel 1 (
    set URL=http://orevista.local:%PORT%
) else (
    set URL=http://localhost:%PORT%
)

if not exist "%PYTHON%" (
    echo ERROR: Python runtime not found.
    echo Please run setup.bat first.
    echo.
    pause
    exit /b 1
)

set CSV=%ROOT%data\Hackathon 2026 - Block Model.csv
if not exist "%CSV%" (
    if exist "%ROOT%..\Hackathon 2026 - Block Model.csv" (
        copy "%ROOT%..\Hackathon 2026 - Block Model.csv" "%CSV%" >nul
        echo Block model CSV copied.
    )
)

echo Starting OreVista at %URL%
echo Opening browser in 3 seconds...
echo Keep this window open. Press Ctrl+C to stop.
echo.

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start %URL%"

cd /d "%BACKEND%"
"%PYTHON%" -m uvicorn main:app --host 0.0.0.0 --port %PORT%

endlocal
