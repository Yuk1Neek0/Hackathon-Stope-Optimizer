# OreVista — Underground Stope Shape Optimizer

A full-stack desktop web application for optimising underground gold mine stope shapes using 3D prefix-sum sliding windows, dynamic programming, and a Rust/Rayon parallel compute engine.

Built for **Hackathon 2026** — runs fully offline on a local machine or USB drive.

> **Technical Support:** sikai.han@cambriancollege.ca

---

## What It Does

Given a block model CSV (XYZ grid with gold grade and density per block), OreVista finds the set of **non-overlapping fixed-size stopes** that maximises recovered gold value — while respecting Z-level alignment and economic cutoffs.

### Hackathon Spec (Part 1 mandatory)
| Parameter | Value |
|-----------|-------|
| Stope Length (X) | 20 m (4 blocks) |
| Stope Thickness (Y) | 5 m (1 block) |
| Stope Height (Z) | 30 m (6 blocks) |
| Minimum Cutoff Grade | **10 g/t Au** |
| Block size | 5 m × 5 m × 5 m |

---

## Key Features

- **Rust/Rayon optimizer** — true multi-core parallelism via PyO3. 20× faster than baseline serial Python
- **Interactive 3D viewer** — React Three Fiber / Three.js, ore body heatmap, stope click-to-detail, screenshot & crop
- **Scenario comparison** — side-by-side two cutoff runs with Z-level offset control
- **Grade–Tonnage curve** — sensitivity analysis across cutoff grades
- **DXF + CSV export** — CAD-ready stope outlines and full stope report
- **Live Au spot price** — real-time gold price feeds into NSV calculations
- **Fully offline / USB portable** — no internet required after setup

---

## Distribution Workflow

The developer maintains the codebase and the portable bundle, and distributes them directly to clients. Clients do not need access to any repository or external service.

```
Developer                              Client
─────────────────────────────          ──────────────────────────────────────
1. Run prepare_usb.bat
   → builds _portable\ bundle
2. Packages project folder        →   Receives project folder
   (code + _portable\) and             (via USB, file transfer, etc.)
   distributes to clients
                                       3. Run setup.bat   (first time only)
                                       4. Run start.bat   (every time)
                                       5. Optional: copy folder to USB
                                          for use on other machines
```

- **Developer** keeps the source code and `_portable\` bundle up to date. Whenever the Rust core or Python dependencies change, `prepare_usb.bat` is re-run to rebuild the bundle. The updated project folder is then redistributed to clients.
- **Clients** receive the complete project folder directly from the developer. No internet connection, no build tools, and no technical knowledge is required — just run `setup.bat` once, then `start.bat` every time.
- **USB portability** — once set up, clients can copy the entire project folder onto a USB drive and run it on any other Windows machine the same way. The bundle is fully self-contained.

---

## Client Setup

No Python, Node.js, or Rust installation needed. No internet required.

### Step 1 — Get the project folder

Receive the project folder from the developer (via USB, file transfer, or any other means). It should already contain a `_portable\` folder alongside `setup.bat` and `start.bat`.

### Step 2 — Run `setup.bat` (first time only)

Double-click **`setup.bat`** (or right-click → **Run as Administrator** for best results).

What it does:
- Extracts the bundled Python runtime into `python-embed\`
- Detects and fixes Python version mismatches automatically
- Installs all Python packages from the offline wheel cache
- Copies the Rust acceleration module (`rust_core.pyd`)
- Registers **`orevista.local`** in your hosts file so the app opens at a friendly URL

> **Admin rights** are needed only for the hosts file step. If you skip it, the app still works at `http://localhost:8000`.

### Step 3 — Run `start.bat`

Double-click **`start.bat`**.

- Starts the FastAPI backend on port 8000
- Opens your browser automatically at **`http://orevista.local:8000`** (or `http://localhost:8000` if the hostname wasn't registered)
- Keep the window open while using the app — press **Ctrl+C** to stop

---

## Preparing a USB / New Machine Bundle (`prepare_usb.bat`)

Run this **on your developer machine** to build a self-contained bundle that can be copied to any USB drive or Windows PC.

### Developer machine prerequisites

Before running `prepare_usb.bat`, install these three tools:

| Tool | Why needed | Install |
|------|-----------|---------|
| **Rust + Cargo** | Compiles the `rust_core` extension | `winget install Rustlang.Rustup` then restart terminal |
| **Maturin** | Builds the Rust → Python `.pyd` wheel | `pip install maturin` |
| **Node.js LTS** | Builds the React frontend | `winget install OpenJS.NodeJS.LTS` |

> Everything else (Python 3.11 embeddable, get-pip.py, all Python wheels) is downloaded automatically by the script. An internet connection is required when running `prepare_usb.bat`, but **not** on the target machine.

```bat
prepare_usb.bat
```

What it does, step by step:

| Step | Action |
|------|--------|
| 1 | Downloads Python 3.11.9 embeddable zip |
| 2 | Downloads `get-pip.py` |
| 3 | Builds the Rust wheel (`rust_core.pyd`) for cp311 via maturin |
| 4 | Downloads all Python package wheels offline (no internet needed on target) |
| 5 | Builds the React frontend (`npm run build`) |
| 6 | Copies frontend dist into `backend\frontend\dist\` |

Output is written to the **`_portable\`** folder. Copy the entire project directory (including `_portable\`) to a USB drive.

**On the target machine:** run `setup.bat` then `start.bat`.

---

## Developer Setup (from source)

### Requirements

| Tool | Version |
|------|---------|
| Python | 3.11 |
| Node.js | 18+ |
| Rust | stable |
| maturin | 1.5+ |

### 1. Clone

```bash
git clone https://github.com/Yuk1Neek0/Hackathon-Stope-Optimizer.git
cd Hackathon-Stope-Optimizer
```

### 2. Build the Rust wheel

```bash
cd rust_core
maturin develop --release
cd ..
```

> Install Rust first if needed: https://rustup.rs

### 3. Install backend dependencies

```bash
cd backend
pip install -r requirements.txt
```

### 4. Start dev servers

Use **`dev.bat`** to start both servers at once:

```bat
dev.bat
```

Or manually:

**Terminal 1 — Backend**
```bash
cd backend
uvicorn main:app --port 8000 --reload
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** for the live-reload dev frontend.

---

## Project Structure

```
stope-optimizer/
├── backend/
│   ├── main.py              # FastAPI app — REST endpoints, startup
│   ├── optimizer.py         # 3D prefix-sum + 1D DP, Rust/Python dispatch
│   ├── parser.py            # Block model CSV loader (Polars)
│   ├── exporter.py          # DXF export (ezdxf)
│   ├── reporter.py          # CSV stope report
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── App.jsx
│       └── components/
│           ├── ParameterPanel.jsx     # Sidebar: cutoff, economics
│           ├── StopViewer3D.jsx       # Three.js 3D viewer + screenshot
│           ├── ReportTable.jsx        # Metric grid + stope table
│           ├── ScenarioCompare.jsx    # Two-scenario comparison
│           ├── GradeTonnageCurve.jsx  # Sensitivity curve
│           ├── PerformancePanel.jsx   # CPU monitor + Rust toggle
│           ├── SplashScreen.jsx       # Startup loader
│           └── HelpPanel.jsx          # Built-in manual
├── rust_core/
│   ├── src/lib.rs            # Rust extension: precompute_rs, optimize_all_rs
│   └── Cargo.toml
├── scripts/                  # Developer utilities
│   ├── build_rust.bat        # Rebuild rust_core wheel only
│   ├── dev.bat               # Start backend + frontend dev servers
│   ├── extract_pyd_helper.py # Extracts .pyd from built wheel
│   ├── prepare_usb_gen.py    # Generator for prepare_usb.bat
│   └── setup_gen.py          # Generator for setup.bat
├── docs/                     # Documentation
│   ├── CHANGES.md
│   ├── presentation.html
│   └── technical-notes.md
├── data/
│   └── Hackathon 2026 - Block Model.csv
├── _portable/                # Built by prepare_usb.bat (or download from Releases)
├── prepare_usb.bat           # Developer: build portable bundle
├── setup.bat                 # End user: first-time setup
├── start.bat                 # End user: launch app
└── env_check.bat             # Developer: verify environment is correctly set up
```

---

## Algorithm Overview

### Stage 0 — CSV Parse (`parser.py`, Polars)
Reads block model, builds 3D grade and density grids.

### Stage 1 — Grid Precompute (`precompute_rs`, Rust)
Three independent 3D sliding-window prefix sums (WAG, tonnes, gold) via `rayon::join`. Results cached as `.gridcache` binary — subsequent loads take ~0.03s.

### Stage 2 — Z-Start Search (`find_best_z_start_rs`, Rust)
6 candidate Z offsets (0–25 m) evaluated in parallel. Picks the offset maximising total gold above cutoff.

### Stage 3 — DP + JSON (`optimize_all_rs`, Rust)
For each (Z-level × Y-strip), runs the 1D DP recurrence:
```
dp[i] = max(dp[i-1], value[i] + dp[i - STOPE_L])
```
All ~22,500 strips processed in parallel by Rayon. Custom `push_fixed`/`itoa` serialiser fused into the same pass.

---

## Performance

| Version | Approach | XL Model time | Speedup |
|---------|----------|---------------|---------|
| v1 | Serial Python | ~18 s | 1× |
| v2 | Python ThreadPoolExecutor | ~7.5 s | 2.4× |
| v3 | Rust DP | ~2.0 s | 9× |
| v4 | Fused Rust (DP+metrics) | ~1.2 s | 15× |
| v5 | push_fixed / itoa | ~1.0 s | 18× |
| **v6** | **f32 + parallel JSON** | **~88 ms** | **~20×** |

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/optimize` | Run optimization, returns stopes + summary |
| `GET` | `/api/blocks` | Ore body blocks as binary Float32 stream |
| `GET` | `/api/blocks/bounds` | World bounds + block count |
| `GET` | `/api/export/dxf` | Download stope DXF |
| `GET` | `/api/export/csv` | Download stope CSV report |
| `POST` | `/api/compare` | Compare two cutoff scenarios |
| `GET` | `/api/grade-tonnage` | Grade–tonnage curve data |
| `GET` | `/api/status` | Model load status |
| `POST` | `/api/upload` | Upload block model CSV |
| `POST` | `/api/upload/dxf` | Upload DXF constraint file |
| `GET` | `/api/available-models` | List CSVs in data/ |
| `POST` | `/api/preload` | Load a named CSV from server |
| `GET` | `/api/performance` | Runtime history + Rust toggle state |
| `GET` | `/api/performance/cpu` | Live per-core CPU usage |
| `POST` | `/api/performance/toggle` | Switch Rust / Python mode |
| `GET` | `/api/gold-price` | Live Au spot price proxy |
