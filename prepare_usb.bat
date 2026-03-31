@echo off
setlocal enabledelayedexpansion

rem ============================================================
rem   prepare_usb.bat — DEVELOPER MACHINE ONLY
rem
rem   Prerequisites (must be installed before running):
rem     1. Rust + Cargo   — winget install Rustlang.Rustup
rem     2. Maturin        — pip install maturin
rem     3. Node.js LTS    — winget install OpenJS.NodeJS.LTS
rem
rem   Internet connection required (downloads Python embed,
rem   get-pip.py, and all Python wheels automatically).
rem
rem   Output goes to _portable\  — copy entire project to USB.
rem   On target machine: run setup.bat then start.bat
rem ============================================================

echo ============================================================
echo   OreVista - Prepare USB
echo ============================================================
echo.

set "ROOT=%~dp0"
set "PORTABLE=%ROOT%_portable"
set "WHEELS=%PORTABLE%\wheels"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "DIST_DST=%BACKEND%\frontend\dist"
set "RUST_CORE=%ROOT%rust_core"
set "MATURIN="
if exist "C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python311\Scripts\maturin.exe" set "MATURIN=C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python311\Scripts\maturin.exe"
if not defined MATURIN if exist "C:\Users\%USERNAME%\.cargo\bin\maturin.exe" set "MATURIN=C:\Users\%USERNAME%\.cargo\bin\maturin.exe"
if not defined MATURIN for /f "delims=" %%M in ('where maturin 2^>nul') do set "MATURIN=%%M"
set "PY_VERSION=3.11.9"
set "PY_ZIP=python-%PY_VERSION%-embed-amd64.zip"
set "PY_EXE=python-%PY_VERSION%-amd64.exe"
set "PY_URL=https://www.python.org/ftp/python/%PY_VERSION%/%PY_ZIP%"
set "PY_FULL_URL=https://www.python.org/ftp/python/%PY_VERSION%/%PY_EXE%"
set "GETPIP_URL=https://bootstrap.pypa.io/get-pip.py"
set "PY311_DIR=%PORTABLE%\python311-full"
set "PYD_DEST=%PORTABLE%\rust_core.pyd"

if not exist "%PORTABLE%" mkdir "%PORTABLE%"
if not exist "%WHEELS%" mkdir "%WHEELS%"

echo [1/6] Downloading Python %PY_VERSION% embeddable...
if exist "%PORTABLE%\%PY_ZIP%" (
    echo Already downloaded.
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri \"%PY_URL%\" -OutFile \"%PORTABLE%\%PY_ZIP%\" -UseBasicParsing"
    if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    echo Downloaded.
)

echo.
echo [2/6] Downloading get-pip.py...
if exist "%PORTABLE%\get-pip.py" (
    echo Already downloaded.
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri \"%GETPIP_URL%\" -OutFile \"%PORTABLE%\get-pip.py\" -UseBasicParsing"
    if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    echo Downloaded.
)

echo.
echo [3/6] Building Rust wheel (rust_core.pyd)...
if not defined MATURIN (
    echo ERROR: maturin not found. Install with: pip install maturin
    pause & exit /b 1
)
if exist "%PYD_DEST%" (
    echo rust_core.pyd already built, skipping.
    goto step4
)
set "PY311="
if exist "C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python311\python.exe" set "PY311=C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python311\python.exe"
if not defined PY311 if exist "C:\Python311\python.exe" set "PY311=C:\Python311\python.exe"
if not defined PY311 if exist "%PY311_DIR%\python.exe" set "PY311=%PY311_DIR%\python.exe"
if not defined PY311 (
    echo Python 3.11 not found. Downloading installer...
    if not exist "%PORTABLE%\%PY_EXE%" (
        powershell -NoProfile -Command "Invoke-WebRequest -Uri \"%PY_FULL_URL%\" -OutFile \"%PORTABLE%\%PY_EXE%\" -UseBasicParsing"
        if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    )
    "%PORTABLE%\%PY_EXE%" /quiet InstallAllUsers=0 TargetDir="%PY311_DIR%" Include_pip=1 Include_lib=1 Include_dev=1
    if errorlevel 1 ( echo ERROR: Python 3.11 install failed. & pause & exit /b 1 )
    set "PY311=%PY311_DIR%\python.exe"
    echo Python 3.11 installed.
) else (
    echo Found Python 3.11: %PY311%
)
pushd "%RUST_CORE%"
"%MATURIN%" build --release --interpreter "%PY311%"
if errorlevel 1 ( echo ERROR: maturin build failed. & popd & pause & exit /b 1 )
popd
echo Extracting .pyd from wheel...
python "%~dp0scripts\extract_pyd_helper.py" "%RUST_CORE%\target\wheels" "%PYD_DEST%"
if errorlevel 1 ( echo ERROR: Could not extract .pyd. & pause & exit /b 1 )
echo rust_core.pyd bundled.
echo Copying Visual C++ runtime DLLs...
for %%D in ("%PY311%\..\vcruntime*.dll") do copy /Y "%%D" "%PORTABLE%\%%~nxD" >nul
echo Runtime DLLs bundled.

:step4
echo.
echo [4/6] Downloading Python package wheels...
pip download pip setuptools wheel -d "%WHEELS%" --quiet
pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%" --platform win_amd64 --python-version 3.11 --only-binary=:all: --quiet
if errorlevel 1 (
    echo Retrying without platform restriction...
    pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%" --quiet
    if errorlevel 1 ( echo ERROR: pip download failed. & pause & exit /b 1 )
)
echo Wheels downloaded.

echo.
echo [5/6] Building React frontend...
if not exist "%FRONTEND%\node_modules" (
    pushd "%FRONTEND%"
    call npm install
    if errorlevel 1 ( echo ERROR: npm install failed. & popd & pause & exit /b 1 )
    popd
)
pushd "%FRONTEND%"
call npm run build
if errorlevel 1 ( echo ERROR: npm build failed. & popd & pause & exit /b 1 )
popd

echo.
echo [6/6] Copying frontend dist...
if not exist "%BACKEND%\frontend" mkdir "%BACKEND%\frontend"
xcopy /E /I /Y "%FRONTEND%\dist" "%DIST_DST%" >nul
echo Frontend ready.

echo.
echo ============================================================
echo   USB is ready! Copy this folder to USB.
echo   On target machine: run setup.bat then start.bat
echo ============================================================
echo.
pause
endlocal
