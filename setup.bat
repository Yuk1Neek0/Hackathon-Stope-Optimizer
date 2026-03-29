@echo off
setlocal

echo ============================================================
echo   OreVista Setup (no internet or pre-installed tools needed)
echo ============================================================
echo.

set ROOT=%~dp0
set PORTABLE=%ROOT%_portable
set PYEMBED=%ROOT%python-embed
set PYTHON=%PYEMBED%\python.exe
set PIP=%PYEMBED%\Scripts\pip.exe
set WHEELS=%PORTABLE%\wheels
set BACKEND=%ROOT%backend

if not exist "%PORTABLE%" (
    echo ERROR: _portable folder not found.
    echo This USB was not prepared correctly.
    echo Run prepare_usb.bat on the development machine first.
    echo.
    pause
    exit /b 1
)

set PY_ZIP=
for %%F in ("%PORTABLE%\python-*-embed-amd64.zip") do set PY_ZIP=%%F

if "%PY_ZIP%"=="" (
    echo ERROR: Python zip not found in _portable\
    echo Run prepare_usb.bat on the development machine first.
    echo.
    pause
    exit /b 1
)

echo [1/4] Setting up Python runtime...

if exist "%PYTHON%" (
    echo Python already extracted.
) else (
    echo Extracting Python...
    powershell -NoProfile -Command "Expand-Archive -Path '%PY_ZIP%' -DestinationPath '%PYEMBED%' -Force"
    if errorlevel 1 (
        echo ERROR: Failed to extract Python.
        pause
        exit /b 1
    )
    for %%F in ("%PYEMBED%\python*._pth") do (
        powershell -NoProfile -Command "(Get-Content '%%F') -replace '#import site','import site' | Set-Content '%%F'"
    )
)

if exist "%PIP%" (
    echo pip already installed.
) else (
    echo Installing pip...
    "%PYTHON%" "%PORTABLE%\get-pip.py" --no-index --find-links="%WHEELS%" --quiet
    if errorlevel 1 (
        echo ERROR: pip installation failed.
        pause
        exit /b 1
    )
    echo pip ready.
)

echo.
echo [2/4] Installing Python packages (offline)...

"%PYTHON%" -c "import fastapi" >nul 2>&1
if errorlevel 1 (
    "%PIP%" install --no-index --find-links="%WHEELS%" -r "%BACKEND%\requirements.txt" --quiet
    if errorlevel 1 (
        echo ERROR: Package installation failed.
        echo Re-run prepare_usb.bat on the development machine.
        pause
        exit /b 1
    )
    echo All packages installed.
) else (
    echo Packages already installed, skipping.
)

echo.
echo [3/4] Installing Rust wheel (rust_core.pyd)...
if exist "%PORTABLE%\rust_core.pyd" (
    if not exist "%PYEMBED%\Lib\site-packages" mkdir "%PYEMBED%\Lib\site-packages"
    copy /Y "%PORTABLE%\rust_core.pyd" "%PYEMBED%\Lib\site-packages\rust_core.pyd" >nul
    echo rust_core.pyd installed — Rust acceleration enabled.
) else (
    echo WARNING: rust_core.pyd not found in _portable\
    echo          Rust acceleration will not be available.
    echo          The app will still work using Python fallback.
)

echo.
echo [4/4] Checking frontend...

if exist "%BACKEND%\frontend\dist\index.html" (
    echo Frontend is ready.
) else (
    echo WARNING: Frontend not found. Web UI will not be available.
)

echo.
echo ============================================================
echo   Setup complete! Run start.bat to launch OreVista.
echo ============================================================
echo.
pause
endlocal
