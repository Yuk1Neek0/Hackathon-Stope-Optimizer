@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista - Prepare USB (run on YOUR machine before event)
echo ============================================================
echo.
echo This will bundle Python + all packages + built frontend
echo so the USB works on any Windows machine with zero setup.
echo.

set "ROOT=%~dp0"
set "PORTABLE=%ROOT%_portable"
set "WHEELS=%PORTABLE%\wheels"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "DIST_SRC=%FRONTEND%\dist"
set "DIST_DST=%BACKEND%\frontend\dist"

set "PY_VERSION=3.12.9"
set "PY_ZIP=python-%PY_VERSION%-embed-amd64.zip"
set "PY_URL=https://www.python.org/ftp/python/%PY_VERSION%/%PY_ZIP%"
set "GETPIP_URL=https://bootstrap.pypa.io/get-pip.py"

:: ── Step 1: Create _portable directory ──────────────────────────────────────
echo [1/5] Creating _portable directory...
if not exist "%PORTABLE%" mkdir "%PORTABLE%"
if not exist "%WHEELS%"   mkdir "%WHEELS%"

:: ── Step 2: Download Python embeddable ──────────────────────────────────────
echo.
echo [2/5] Downloading Python %PY_VERSION% embeddable...

if exist "%PORTABLE%\%PY_ZIP%" (
    echo  Already downloaded: %PY_ZIP%
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%PY_URL%' -OutFile '%PORTABLE%\%PY_ZIP%' -UseBasicParsing"
    if !errorlevel! neq 0 (
        echo  ERROR: Failed to download Python embeddable.
        echo  Check internet connection.
        pause & exit /b 1
    )
    echo  Downloaded: %PY_ZIP%
)

:: ── Step 3: Download get-pip.py ──────────────────────────────────────────────
echo.
echo [3/5] Downloading get-pip.py...

if exist "%PORTABLE%\get-pip.py" (
    echo  Already downloaded.
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%GETPIP_URL%' -OutFile '%PORTABLE%\get-pip.py' -UseBasicParsing"
    if !errorlevel! neq 0 (
        echo  ERROR: Failed to download get-pip.py.
        pause & exit /b 1
    )
    echo  Downloaded get-pip.py
)

:: ── Step 4: Download all pip wheels ─────────────────────────────────────────
echo.
echo [4/5] Downloading Python package wheels...
echo  (This downloads all dependencies for offline install on target machine)

pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%" --platform win_amd64 --python-version 3.12 --only-binary=:all:
if !errorlevel! neq 0 (
    echo.
    echo  WARNING: Some packages could not be downloaded as binary wheels.
    echo  Trying without platform restriction...
    pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%"
    if !errorlevel! neq 0 (
        echo  ERROR: pip download failed. Make sure pip is up to date:
        echo    python -m pip install --upgrade pip
        pause & exit /b 1
    )
)
echo  All wheels saved to %WHEELS%

:: ── Step 5: Build React frontend ────────────────────────────────────────────
echo.
echo [5/5] Building React frontend...

if not exist "%FRONTEND%\node_modules" (
    echo  Running npm install...
    pushd "%FRONTEND%"
    call npm install
    if !errorlevel! neq 0 (
        echo  ERROR: npm install failed.
        popd & pause & exit /b 1
    )
    popd
)

pushd "%FRONTEND%"
call npm run build
if !errorlevel! neq 0 (
    echo  ERROR: npm run build failed.
    popd & pause & exit /b 1
)
popd

:: Copy dist into backend for single-server mode
if not exist "%BACKEND%\frontend" mkdir "%BACKEND%\frontend"
xcopy /E /I /Y "%DIST_SRC%" "%DIST_DST%" >nul
echo  Frontend built and copied to %DIST_DST%

:: ── Done ─────────────────────────────────────────────────────────────────────
echo.
echo ============================================================
echo   USB is ready!
echo.
echo   What was bundled:
echo     _portable\%PY_ZIP%   (Python runtime)
echo     _portable\get-pip.py          (pip installer)
echo     _portable\wheels\             (all Python packages)
echo     backend\frontend\dist\        (built web UI)
echo.
echo   Copy the entire stope-optimizer folder to USB.
echo   On target machine: run setup.bat, then start.bat
echo ============================================================
echo.
pause
endlocal
