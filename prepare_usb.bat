@echo off
setlocal

echo ============================================================
echo   OreVista - Prepare USB (run on YOUR machine before event)
echo ============================================================
echo.

set ROOT=%~dp0
set PORTABLE=%ROOT%_portable
set WHEELS=%PORTABLE%\wheels
set BACKEND=%ROOT%backend
set FRONTEND=%ROOT%frontend
set DIST_DST=%BACKEND%\frontend\dist

set PY_VERSION=3.12.9
set PY_ZIP=python-%PY_VERSION%-embed-amd64.zip
set PY_URL=https://www.python.org/ftp/python/%PY_VERSION%/%PY_ZIP%
set GETPIP_URL=https://bootstrap.pypa.io/get-pip.py

if not exist "%PORTABLE%" mkdir "%PORTABLE%"
if not exist "%WHEELS%"   mkdir "%WHEELS%"

echo [1/5] Downloading Python %PY_VERSION% embeddable...
if exist "%PORTABLE%\%PY_ZIP%" (
    echo Already downloaded.
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%PY_URL%' -OutFile '%PORTABLE%\%PY_ZIP%' -UseBasicParsing"
    if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    echo Downloaded %PY_ZIP%
)

echo.
echo [2/5] Downloading get-pip.py...
if exist "%PORTABLE%\get-pip.py" (
    echo Already downloaded.
) else (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%GETPIP_URL%' -OutFile '%PORTABLE%\get-pip.py' -UseBasicParsing"
    if errorlevel 1 ( echo ERROR: Download failed. & pause & exit /b 1 )
    echo Downloaded get-pip.py
)

echo.
echo [3/5] Downloading Python package wheels...
pip download pip setuptools wheel -d "%WHEELS%" --quiet
pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%" --platform win_amd64 --python-version 3.12 --only-binary=:all: --quiet
if errorlevel 1 (
    echo Retrying without platform restriction...
    pip download -r "%BACKEND%\requirements.txt" -d "%WHEELS%" --quiet
    if errorlevel 1 ( echo ERROR: pip download failed. & pause & exit /b 1 )
)
echo Wheels downloaded.

echo.
echo [4/5] Building React frontend...
if not exist "%FRONTEND%\node_modules" (
    pushd "%FRONTEND%"
    call npm install
    if errorlevel 1 ( echo ERROR: npm install failed. & popd & pause & exit /b 1 )
    popd
)
pushd "%FRONTEND%"
call npm run build
if errorlevel 1 ( echo ERROR: npm run build failed. & popd & pause & exit /b 1 )
popd

echo.
echo [5/5] Copying frontend dist...
if not exist "%BACKEND%\frontend" mkdir "%BACKEND%\frontend"
xcopy /E /I /Y "%FRONTEND%\dist" "%DIST_DST%" >nul
echo Frontend ready.

echo.
echo ============================================================
echo   USB is ready!
echo   Copy the stope-optimizer folder to USB.
echo   On target machine: run setup.bat then start.bat
echo ============================================================
echo.
pause
endlocal
