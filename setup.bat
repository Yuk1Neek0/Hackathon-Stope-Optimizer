@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista Setup  (no internet or pre-installed tools needed)
echo ============================================================
echo.

set "ROOT=%~dp0"
set "PORTABLE=%ROOT%_portable"
set "PYEMBED=%ROOT%python-embed"
set "PYTHON=%PYEMBED%\python.exe"
set "PIP=%PYEMBED%\Scripts\pip.exe"
set "WHEELS=%PORTABLE%\wheels"
set "BACKEND=%ROOT%backend"

:: ── Check _portable bundle exists ────────────────────────────────────────────
if not exist "%PORTABLE%" (
    echo  ERROR: _portable folder not found.
    echo  This USB was not prepared correctly.
    echo  Run prepare_usb.bat on the development machine first.
    echo.
    pause & exit /b 1
)

:: Find the Python zip in _portable
set "PY_ZIP="
for %%F in ("%PORTABLE%\python-*-embed-amd64.zip") do set "PY_ZIP=%%F"

if not defined PY_ZIP (
    echo  ERROR: Python embeddable zip not found in _portable\
    echo  Run prepare_usb.bat on the development machine first.
    echo.
    pause & exit /b 1
)

:: ── Step 1: Extract Python embeddable ────────────────────────────────────────
echo [1/3] Setting up Python runtime...

if exist "%PYTHON%" (
    echo  Python already extracted, skipping.
) else (
    echo  Extracting %PY_ZIP%...
    powershell -NoProfile -Command "Expand-Archive -Path '%PY_ZIP%' -DestinationPath '%PYEMBED%' -Force"
    if !errorlevel! neq 0 (
        echo  ERROR: Failed to extract Python.
        pause & exit /b 1
    )

    :: Enable site-packages in embeddable Python (required for pip to work)
    for %%F in ("%PYEMBED%\python*._pth") do (
        powershell -NoProfile -Command "(Get-Content '%%F') -replace '#import site','import site' | Set-Content '%%F'"
    )

    :: Install pip from bundled get-pip.py (no internet)
    echo  Installing pip...
    "%PYTHON%" "%PORTABLE%\get-pip.py" --no-index --find-links="%WHEELS%" --quiet
    if !errorlevel! neq 0 (
        echo  ERROR: pip installation failed.
        pause & exit /b 1
    )
    echo  Python ready.
)

:: ── Step 2: Install Python packages from local wheels ────────────────────────
echo.
echo [2/3] Installing Python packages (offline, from USB)...

:: Check if already installed by testing for fastapi
"%PYTHON%" -c "import fastapi" >nul 2>&1
if !errorlevel! == 0 (
    echo  Packages already installed, skipping.
) else (
    "%PIP%" install --no-index --find-links="%WHEELS%" -r "%BACKEND%\requirements.txt" --quiet
    if !errorlevel! neq 0 (
        echo  ERROR: Package installation failed.
        echo  The wheel bundle may be incomplete. Re-run prepare_usb.bat.
        pause & exit /b 1
    )
    echo  All packages installed.
)

:: ── Step 3: Verify frontend is ready ─────────────────────────────────────────
echo.
echo [3/3] Checking frontend...

if exist "%BACKEND%\frontend\dist\index.html" (
    echo  Frontend is ready.
) else (
    echo  WARNING: Built frontend not found at backend\frontend\dist\
    echo  The web UI will not be available.
    echo  Re-run prepare_usb.bat on the development machine.
)

:: ── Done ─────────────────────────────────────────────────────────────────────
echo.
echo ============================================================
echo   Setup complete!
echo   Run start.bat to launch OreVista.
echo ============================================================
echo.
pause
endlocal
