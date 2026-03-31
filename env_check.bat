@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista -- Environment Check
echo ============================================================
echo.

set PASS=0
set FAIL=0
set WARN=0

goto :main

:ok
  echo   [OK]   %~1
  set /a PASS+=1
  goto :eof

:fail
  echo   [FAIL] %~1
  set /a FAIL+=1
  goto :eof

:warn
  echo   [WARN] %~1
  set /a WARN+=1
  goto :eof

:main

rem =============================================================
echo [1/5] Portable Bundle
echo ------------------------------------------------------------
if exist "_portable" (
  call :ok "_portable folder found"
) else (
  call :fail "_portable folder missing -- download _portable.zip from GitHub Releases and unzip here"
)
set PY_ZIP_FOUND=0
for %%F in ("_portable\python-*-embed-amd64.zip") do set PY_ZIP_FOUND=1
if "!PY_ZIP_FOUND!"=="1" (
  call :ok "Python embeddable zip found in _portable"
) else (
  call :fail "Python embeddable zip missing in _portable -- re-download _portable.zip"
)
if exist "_portable\rust_core.pyd" (
  call :ok "rust_core.pyd found in _portable (Rust acceleration ready)"
) else (
  call :warn "rust_core.pyd missing -- optimizer will use slower Python fallback (~18s vs ~88ms)"
)
if exist "_portable\wheels" (
  call :ok "_portable\wheels folder found (offline Python packages)"
) else (
  call :fail "_portable\wheels missing -- re-download _portable.zip"
)
echo.

rem =============================================================
echo [2/5] Python Runtime (installed by setup.bat)
echo ------------------------------------------------------------
if exist "python-embed\python.exe" (
  for /f "tokens=2" %%V in ('"python-embed\python.exe" --version 2^>^&1') do set PYVER=%%V
  call :ok "python-embed\python.exe found (Python !PYVER!)"
) else (
  call :warn "python-embed not set up yet -- run setup.bat first"
)
if exist "python-embed\Scripts\pip.exe" (
  call :ok "pip installed in python-embed"
) else (
  call :warn "pip not found -- run setup.bat to install"
)
echo.

rem =============================================================
echo [3/5] Python Packages (installed by setup.bat)
echo ------------------------------------------------------------
if exist "python-embed\python.exe" (
  for %%P in (fastapi uvicorn polars numpy orjson ezdxf httpx psutil aiofiles) do (
    "python-embed\python.exe" -c "import %%P" >nul 2>&1
    if errorlevel 1 (
      call :fail "%%P not installed -- run setup.bat"
    ) else (
      call :ok "%%P"
    )
  )
  "python-embed\python.exe" -c "import rust_core" >nul 2>&1
  if errorlevel 1 (
    call :warn "rust_core not loaded -- optimizer will use Python fallback (~18s vs ~88ms)"
  ) else (
    call :ok "rust_core (Rust acceleration active)"
  )
) else (
  call :warn "Skipping package check -- run setup.bat first"
)
echo.

rem =============================================================
echo [4/5] Frontend and Data
echo ------------------------------------------------------------
if exist "backend\frontend\dist\index.html" (
  call :ok "backend\frontend\dist built (app UI ready)"
) else (
  call :fail "Frontend dist missing -- run setup.bat to copy it"
)
set DATA_FOUND=0
for %%F in ("data\*.csv") do set DATA_FOUND=1
for %%F in ("backend\data\*.csv") do set DATA_FOUND=1
if "!DATA_FOUND!"=="1" (
  call :ok "Block model CSV found"
) else (
  call :warn "No block model CSV -- upload one via the app after starting"
)
echo.

rem =============================================================
echo [5/5] Network / Ports
echo ------------------------------------------------------------
netstat -ano 2>nul | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
  call :warn "Port 8000 already in use -- stop any running instance before launching"
) else (
  call :ok "Port 8000 free"
)
findstr /C:"orevista.local" "C:\Windows\System32\drivers\etc\hosts" >nul 2>&1
if not errorlevel 1 (
  call :ok "orevista.local registered -- app opens at http://orevista.local:8000"
) else (
  call :warn "orevista.local not registered -- app will open at http://localhost:8000"
  echo         To register: run setup.bat as Administrator
)
echo.

rem =============================================================
echo ============================================================
echo   RESULTS:   Passed: !PASS!   Warnings: !WARN!   Failed: !FAIL!
echo ============================================================
if !FAIL! GTR 0 (
  echo.
  echo   [!!] Fix the FAIL items above, then re-run setup.bat.
  echo        See README.md for setup instructions.
) else if !WARN! GTR 0 (
  echo.
  echo   Ready to run. Review warnings above if something seems wrong.
  echo   Run start.bat to launch OreVista.
) else (
  echo.
  echo   All checks passed -- run start.bat to launch OreVista.
)
echo.
pause
endlocal
