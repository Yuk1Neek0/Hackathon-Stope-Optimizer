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

rem Extract expected version from zip filename (e.g. python-3.11.9-embed-amd64.zip -> 3.11.9)
set "PY_ZIP_NAME=%PY_ZIP%"
for %%F in ("%PY_ZIP%") do set "PY_ZIP_NAME=%%~nxF"
set "EXPECTED_VER="
for /f "tokens=2 delims=-" %%V in ("%PY_ZIP_NAME%") do set "EXPECTED_VER=%%V"

rem Extract major.minor from expected version (e.g. 3.11.9 -> 3.11)
set "EXPECTED_MM="
for /f "tokens=1,2 delims=." %%A in ("%EXPECTED_VER%") do set "EXPECTED_MM=%%A.%%B"

if exist "%PYTHON%" (
    rem Check if installed version matches expected
    for /f "tokens=2" %%V in ('"%PYTHON%" --version 2^>^&1') do set "ACTUAL_VER=%%V"
    set "ACTUAL_MM="
    for /f "tokens=1,2 delims=." %%A in ("!ACTUAL_VER!") do set "ACTUAL_MM=%%A.%%B"

    if not "!ACTUAL_MM!"=="!EXPECTED_MM!" (
        echo WARNING: python-embed is Python !ACTUAL_VER! but _portable requires Python %EXPECTED_VER%.
        echo Removing stale runtime and re-extracting...
        rmdir /s /q "%PYEMBED%"
        if exist "%PYEMBED%" ( echo ERROR: Could not remove python-embed. Close any apps using it and retry. & pause & exit /b 1 )
        goto :extract_python
    )
    echo Python !ACTUAL_VER! already extracted ^(matches required %EXPECTED_VER%^).
    goto :after_extract
)

:extract_python
echo Extracting Python %EXPECTED_VER%...
powershell -NoProfile -Command "Expand-Archive -Path \"%PY_ZIP%\" -DestinationPath \"%PYEMBED%\" -Force"
if errorlevel 1 ( echo ERROR: Extract failed. & pause & exit /b 1 )
for %%F in ("%PYEMBED%\python*._pth") do (
    powershell -NoProfile -Command "(Get-Content '%%F') -replace '#import site','import site' | Set-Content '%%F'"
)
echo Python ready.

:after_extract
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
echo [5/6] Setting up frontend...
if exist "%BACKEND%\frontend\dist\index.html" (
    echo Frontend already in place.
) else if exist "%ROOT%frontend\dist\index.html" (
    echo Copying frontend dist to backend...
    if not exist "%BACKEND%\frontend\dist" mkdir "%BACKEND%\frontend\dist"
    xcopy /E /I /Y "%ROOT%frontend\dist" "%BACKEND%\frontend\dist" >nul
    echo Frontend ready.
) else (
    echo WARNING: Frontend dist not found. The app UI will not load.
    echo Run prepare_usb.bat on a developer machine to build the frontend.
)

echo.
echo [6/6] Registering orevista.local hostname...
set "HOSTS_FILE=C:\Windows\System32\drivers\etc\hosts"
set "HOSTS_ENTRY=127.0.0.1 orevista.local"
findstr /C:"orevista.local" "%HOSTS_FILE%" >nul 2>&1
if not errorlevel 1 (
    echo orevista.local already registered.
) else (
    net session >nul 2>&1
    if errorlevel 1 (
        echo WARNING: Not running as Administrator.
        echo To use http://orevista.local:8000, run setup.bat as Administrator.
        echo Alternatively, the app will still work at http://localhost:8000.
    ) else (
        echo %HOSTS_ENTRY% >> "%HOSTS_FILE%"
        echo orevista.local registered successfully.
    )
)

echo.
echo ============================================================
echo   Setup complete! Run start.bat to launch OreVista.
echo   App will open at: http://orevista.local:8000
echo ============================================================
echo.
pause
endlocal
