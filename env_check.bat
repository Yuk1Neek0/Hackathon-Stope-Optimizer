@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo   OreVista -- Developer Environment Check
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
echo [1/7] Python
echo ------------------------------------------------------------
where python >nul 2>&1
if errorlevel 1 (
  call :fail "Python not found in PATH -- install from https://python.org/downloads"
  goto :python_done
)
for /f "tokens=2" %%V in ('python --version 2^>^&1') do set PYVER=%%V
echo         Found: Python !PYVER!
for /f "tokens=1,2 delims=." %%A in ("!PYVER!") do ( set PYMAJ=%%A & set PYMIN=%%B )
if not "!PYMAJ!"=="3" (
  call :fail "Python !PYVER! is not Python 3"
  goto :python_done
)
if !PYMIN! LSS 11 (
  call :fail "Python !PYVER! too old -- need 3.11+. The Rust wheel requires Python 3.11."
  goto :python_done
)
if !PYMIN! GTR 13 (
  call :warn "Python !PYVER! -- untested above 3.13, may work"
) else (
  call :ok "Python !PYVER! (supported: 3.11 - 3.13)"
)
where py >nul 2>&1
if not errorlevel 1 (
  py -3.11 --version >nul 2>&1
  if not errorlevel 1 (
    call :ok "Python 3.11 available via py launcher (needed for cp311 wheel)"
  ) else (
    call :warn "Python 3.11 not found via 'py -3.11' -- prepare_usb.bat needs it"
  )
)
:python_done
echo.

rem =============================================================
echo [2/7] Python Packages (backend)
echo ------------------------------------------------------------
for %%P in (fastapi uvicorn polars numpy orjson ezdxf httpx psutil aiofiles) do (
  python -c "import %%P" >nul 2>&1
  if errorlevel 1 (
    call :fail "%%P not installed  ^(run: pip install -r backend\requirements.txt^)"
  ) else (
    call :ok "%%P"
  )
)
echo.

rem =============================================================
echo [3/7] Rust Core Module
echo ------------------------------------------------------------
python -c "import rust_core" >nul 2>&1
if errorlevel 1 (
  call :warn "rust_core not importable -- optimizer will fall back to Python (~18s vs ~88ms)"
  echo         To build: cd rust_core ^& maturin develop --release
) else (
  call :ok "rust_core importable (Rust acceleration active)"
)
set PYD_FOUND=0
if exist "rust_core\target\wheels\" (
  for %%F in ("rust_core\target\wheels\*.whl") do set PYD_FOUND=1
)
if exist "backend\rust_core-*.whl" set PYD_FOUND=1
if "!PYD_FOUND!"=="1" (
  call :ok "Rust wheel (.whl) found for USB bundling"
) else (
  call :warn "No Rust wheel in rust_core\target\wheels\ -- run prepare_usb.bat to build"
)
echo.

rem =============================================================
echo [4/7] Node.js and npm
echo ------------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
  call :fail "Node.js not found -- install LTS from https://nodejs.org"
) else (
  for /f %%V in ('node --version 2^>^&1') do set NODEVER=%%V
  echo         Found: Node.js !NODEVER!
  set NODEMAJ=!NODEVER:~1!
  for /f "tokens=1 delims=." %%M in ("!NODEMAJ!") do set NODEMAJ=%%M
  if !NODEMAJ! GEQ 18 (
    call :ok "Node.js !NODEVER! (need 18+)"
  ) else (
    call :fail "Node.js !NODEVER! too old -- need v18 or higher"
  )
)
where npm >nul 2>&1
if errorlevel 1 (
  call :fail "npm not found (should come with Node.js)"
) else (
  for /f %%V in ('npm --version 2^>^&1') do call :ok "npm %%V"
)
if exist "frontend\node_modules" (
  call :ok "frontend\node_modules present"
) else (
  call :warn "frontend\node_modules missing -- run: cd frontend && npm install"
)
echo.

rem =============================================================
echo [5/7] Rust and Cargo
echo ------------------------------------------------------------
where rustc >nul 2>&1
if errorlevel 1 (
  call :fail "rustc not found -- install Rust from https://rustup.rs"
) else (
  for /f "tokens=2" %%V in ('rustc --version 2^>^&1') do set RUSTVER=%%V
  call :ok "rustc !RUSTVER!"
)
where cargo >nul 2>&1
if errorlevel 1 (
  call :fail "cargo not found (should come with Rust)"
) else (
  for /f "tokens=2" %%V in ('cargo --version 2^>^&1') do call :ok "cargo %%V"
)
where maturin >nul 2>&1
if errorlevel 1 (
  call :warn "maturin not found -- needed to build Rust wheel (pip install maturin)"
) else (
  for /f "tokens=2" %%V in ('maturin --version 2^>^&1') do call :ok "maturin %%V"
)
echo.

rem =============================================================
echo [6/7] Project Files
echo ------------------------------------------------------------
set FILES_OK=1
for %%F in (
  "backend\main.py"
  "backend\optimizer.py"
  "backend\requirements.txt"
  "frontend\package.json"
  "frontend\src\App.jsx"
  "rust_core\Cargo.toml"
  "rust_core\src\lib.rs"
  "scripts\dev.bat"
  "start.bat"
  "setup.bat"
  "prepare_usb.bat"
) do (
  if exist %%F (
    call :ok %%F
  ) else (
    call :fail %%F " missing"
  )
)
set DATA_FOUND=0
for %%F in ("data\*.csv") do set DATA_FOUND=1
for %%F in ("backend\data\*.csv") do set DATA_FOUND=1
if "!DATA_FOUND!"=="1" (
  call :ok "Block model CSV found"
) else (
  call :warn "No block model CSV found -- place Hackathon 2026 CSV in data\ or backend\data\"
)
if exist "backend\frontend\dist\index.html" (
  call :ok "backend\frontend\dist built (start.bat ready)"
) else (
  call :warn "backend\frontend\dist missing -- run: cd frontend && npm run build"
)
echo.

rem =============================================================
echo [7/7] Network / Ports
echo ------------------------------------------------------------
netstat -ano 2>nul | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
  call :warn "Port 8000 already in use -- stop any running instance before launching"
) else (
  call :ok "Port 8000 free"
)
netstat -ano 2>nul | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
  call :warn "Port 5173 already in use -- stop dev server before running dev.bat"
) else (
  call :ok "Port 5173 free"
)
findstr /C:"orevista.local" "C:\Windows\System32\drivers\etc\hosts" >nul 2>&1
if not errorlevel 1 (
  call :ok "orevista.local registered (http://orevista.local:8000)"
) else (
  call :warn "orevista.local not in hosts file -- app uses http://localhost:8000"
  echo         To register: run setup.bat as Administrator
)
echo.

rem =============================================================
echo ============================================================
echo   RESULTS:   Passed: !PASS!   Warnings: !WARN!   Failed: !FAIL!
echo ============================================================
if !FAIL! GTR 0 (
  echo.
  echo   [!!] Fix the FAIL items above before running the app.
  echo        See README.md for setup instructions.
) else if !WARN! GTR 0 (
  echo.
  echo   Environment is functional. Review warnings above.
) else (
  echo.
  echo   All checks passed. You're good to go!
  echo   Run dev.bat  ^(development mode^) or start.bat ^(production^)
)
echo.
pause
endlocal
