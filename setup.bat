@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista Setup
echo ============================================================
echo.

set "ROOT=%~dp0"
set "PORTABLE=%ROOT%_portable"
set "PYEMBED=%ROOT%python-embed"
set "PYTHON=%PYEMBED%\python.exe"
set "PIP=%PYEMBED%\Scripts\pip.exe"
set "BACKEND=%ROOT%backend"

echo [1/5] Checking portable bundle...
if not exist "%PORTABLE%" (
    echo ERROR: _portable folder not found.
    echo Please ensure the _portable folder is in the same directory as setup.bat.
    echo Run prepare_usb.bat on a developer machine first, then copy the whole folder to USB.
    pause
    exit /b 1
)
echo _portable folder found.

:step2
echo.
echo [2/5] Setting up Python runtime...
set "PY_ZIP="
for %%F in ("%PORTABLE%\python-*-embed-amd64.zip") do set "PY_ZIP=%%F"
if "%PY_ZIP%"=="" ( echo ERROR: Python zip not found in _portable. & pause & exit /b 1 )
if exist "%PYTHON%" (
    echo Python already extracted.
) else (
    echo Extracting Python...
    powershell -NoProfile -Command "Expand-Archive -Path \"%PY_ZIP%\" -DestinationPath \"%PYEMBED%\" -Force"
    if errorlevel 1 ( echo ERROR: Extract failed. & pause & exit /b 1 )
    for %%F in ("%PYEMBED%\python*._pth") do (
        powershell -NoProfile -Command "(Get-Content '%%F') -replace '#import site','import site' | Set-Content '%%F'"
    )
    echo Python ready.
)
if exist "%PIP%" (
    echo pip already installed.
) else (
    echo Installing pip...
    "%PYTHON%" "%PORTABLE%\get-pip.py" --no-index --find-links="%PORTABLE%\wheels" --quiet
    if errorlevel 1 ( echo ERROR: pip install failed. & pause & exit /b 1 )
    echo pip ready.
)

echo.
echo [3/5] Installing Python packages (offline)...
"%PYTHON%" -c "import fastapi" >nul 2>&1
if errorlevel 1 (
    "%PIP%" install --no-index --find-links="%PORTABLE%\wheels" -r "%BACKEND%\requirements.txt" --quiet
    if errorlevel 1 ( echo ERROR: Package install failed. & pause & exit /b 1 )
    echo All packages installed.
) else (
    echo Packages already installed.
)

echo.
echo [4/5] Installing Rust acceleration (rust_core.pyd)...
if exist "%PORTABLE%\rust_core.pyd" (
    if not exist "%PYEMBED%\Lib\site-packages" mkdir "%PYEMBED%\Lib\site-packages"
    copy /Y "%PORTABLE%\rust_core.pyd" "%PYEMBED%\Lib\site-packages\rust_core.pyd" >nul
    for %%D in ("%PORTABLE%\vcruntime*.dll") do copy /Y "%%D" "%PYEMBED%\%%~nxD" >nul
    echo rust_core.pyd installed.
) else (
    echo WARNING: rust_core.pyd not found in _portable - using Python fallback.
)

echo.
echo [5/5] Checking frontend...
if exist "%BACKEND%\frontend\dist\index.html" (
    echo Frontend is ready.
) else (
    echo WARNING: Frontend dist not found at backend\frontend\dist\.
    echo Run prepare_usb.bat on a developer machine to build the frontend.
)

echo.
echo ============================================================
echo   Setup complete! Run start.bat to launch OreVista.
echo ============================================================
echo.
pause
endlocal
