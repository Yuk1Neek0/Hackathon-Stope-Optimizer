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
set "PORTABLE_ZIP=%ROOT%_portable.zip"
set "PORTABLE_URL=https://github.com/Yuk1Neek0/Hackathon-Stope-Optimizer/releases/latest/download/_portable.zip"

echo [1/5] Checking portable bundle...
if exist "%PORTABLE%" (
    echo _portable folder already exists, skipping download.
    goto step2
)
if not exist "%PORTABLE_ZIP%" (
    echo Downloading _portable.zip from GitHub Releases...
    powershell -NoProfile -Command "Invoke-WebRequest -Uri "%PORTABLE_URL%" -OutFile "%PORTABLE_ZIP%" -UseBasicParsing"
    if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    echo Downloaded.
) else (
    echo _portable.zip already downloaded.
)
echo Extracting _portable.zip...
powershell -NoProfile -Command "Expand-Archive -Path "%PORTABLE_ZIP%" -DestinationPath "%ROOT%" -Force"
if errorlevel 1 ( echo ERROR: Extraction failed. & pause & exit /b 1 )
echo Extracted.

:step2
echo.
echo [2/5] Setting up Python runtime...
set "PY_ZIP="
for %%F in ("%PORTABLE%\python-*-embed-amd64.zip") do set "PY_ZIP=%%F"
if "%PY_ZIP%"=="" ( echo ERROR: Python zip not found. & pause & exit /b 1 )
if exist "%PYTHON%" (
    echo Python already extracted.
) else (
    echo Extracting Python...
    powershell -NoProfile -Command "Expand-Archive -Path "%PY_ZIP%" -DestinationPath "%PYEMBED%" -Force"
    if errorlevel 1 ( echo ERROR: Extract failed. & pause & exit /b 1 )
    for %%F in ("%PYEMBED%\python*._pth") do (
        powershell -NoProfile -Command "(Get-Content %%F) -replace '#import site','import site' | Set-Content %%F"
    )
)
if exist "%PIP%" (
    echo pip already installed.
) else (
    echo Installing pip...
    "%PYTHON%" "%PORTABLE%\get-pip.py" --no-index --find-links="%PORTABLE%\wheels" --quiet
    if errorlevel 1 ( echo ERROR: pip failed. & pause & exit /b 1 )
    echo pip ready.
)

echo.
echo [3/5] Installing Python packages (offline)...
"%PYTHON%" -c "import fastapi" >/dev/null 2>&1
if errorlevel 1 (
    "%PIP%" install --no-index --find-links="%PORTABLE%\wheels" -r "%BACKEND%equirements.txt" --quiet
    if errorlevel 1 ( echo ERROR: Package install failed. & pause & exit /b 1 )
    echo All packages installed.
) else (
    echo Packages already installed.
)

echo.
echo [4/5] Installing Rust acceleration (rust_core.pyd)...
if exist "%PORTABLE%ust_core.pyd" (
    if not exist "%PYEMBED%\Lib\site-packages" mkdir "%PYEMBED%\Lib\site-packages"
    copy /Y "%PORTABLE%ust_core.pyd" "%PYEMBED%\Lib\site-packagesust_core.pyd" >nul
    echo rust_core.pyd installed.
) else (
    echo WARNING: rust_core.pyd not found - using Python fallback.
)

echo.
echo [5/5] Checking frontend...
if exist "%BACKEND%rontend\dist\index.html" (
    echo Frontend is ready.
) else (
    echo WARNING: Frontend not found.
)

echo.
echo ============================================================
echo   Setup complete! Run start.bat to launch OreVista.
echo ============================================================
echo.
pause
endlocal
