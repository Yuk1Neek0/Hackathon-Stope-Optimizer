# OreVista — Underground Stope Shape Optimizer

A full-stack web application for optimising underground gold mine stope shapes using 3D prefix-sum sliding windows, dynamic programming, and a Rust/Rayon parallel compute engine.

Built for **Hackathon 2026**.

**Live:** https://hackathon-stope-optimizer-production.up.railway.app

---

## What It Does

Given a block model CSV (XYZ grid with gold grade and density per block), OreVista finds the set of **non-overlapping fixed-size stopes** that maximises recovered gold value — while respecting minimum pillar widths, Z-level alignment, and economic cutoffs.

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

- **Rust/Rayon optimizer** — true multi-core parallelism via PyO3. 20× faster than baseline serial Python.
- **20× speedup** — 18s (serial Python) → 88ms (Rust, XL model, 370K stopes)
- **Two cutoff methods** — WAG grade threshold or full NSV economic filter
- **Interactive 3D viewer** — React Three Fiber / Three.js, ore body heatmap, stope click-to-detail
- **Performance monitor** — live Task-Manager style per-core CPU charts, Rust/Python toggle
- **Lane's Theory cutoffs** — breakeven, incremental, and marginal grades computed live
- **Grade–Tonnage curve** — sensitivity analysis across cutoff grades
- **Scenario comparison** — side-by-side two cutoff runs
- **DXF + CSV export** — CAD-ready stope outlines and full stope report
- **Live Au spot price** — real-time gold price feeds into NSV calculations
- **Docker deployment** — multi-stage build: Node → Rust wheel → Python runtime

---

## Project Structure

```
Hackathon-Stope-Optimizer/
├── backend/
│   ├── main.py          # FastAPI app — all REST endpoints, startup logic
│   ├── optimizer.py     # 3D prefix-sum + 1D DP, Rust/Python dispatch
│   ├── parser.py        # Block model CSV loader (Polars)
│   ├── exporter.py      # DXF export (ezdxf)
│   ├── reporter.py      # CSV stope report
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── App.jsx
│       └── components/
│           ├── ParameterPanel.jsx    # Sidebar: cutoff, pillar, economics
│           ├── StopViewer3D.jsx      # Three.js / R3F 3D viewer
│           ├── ReportTable.jsx       # Sortable stope results table
│           ├── ScenarioCompare.jsx   # Two-scenario comparison
│           ├── GradeTonnageCurve.jsx # Sensitivity curve
│           ├── PerformancePanel.jsx  # CPU monitor + Rust toggle
│           └── HelpPanel.jsx        # Built-in manual
├── rust_core/
│   ├── src/lib.rs        # Rust extension: precompute_rs, optimize_all_rs
│   └── Cargo.toml
├── data/
│   └── generate_large_block_model.py  # Synthetic dataset generator
├── docs/
│   ├── technical-notes.md   # Full algorithm + optimisation documentation
│   ├── improvement.md       # Performance journey v1→v6
│   └── presentation.html    # 12-slide hackathon presentation
├── Dockerfile               # Multi-stage: Node + Rust + Python
└── railway.json             # Railway deployment config
```

---

## Requirements

| Tool | Version | Notes |
|------|---------|-------|
| Python | 3.11 | Rust wheel compiled for cp311 |
| Node.js | 18+ | Frontend build |
| Rust | stable | Required to build rust_core wheel |
| maturin | 1.5+ | Rust → Python wheel compiler |

---

## Local Setup

### 1. Clone

```bash
git clone https://github.com/Yuk1Neek0/Hackathon-Stope-Optimizer.git
cd Hackathon-Stope-Optimizer
```

### 2. Build the Rust wheel (required for full performance)

```bash
cd rust_core
maturin develop --release   # compiles and installs into current Python env
cd ..
```

> Install Rust first if needed: https://rustup.rs

### 3. Install backend dependencies

```bash
cd backend
pip install -r requirements.txt
```

### 4. Install frontend dependencies

```bash
cd frontend
npm install
```

### 5. Run

**Terminal 1 — Backend**
```bash
cd backend
uvicorn main:app --port 8000 --reload
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm run dev
```

Open **http://localhost:5173**.

---

## Running Without a Block Model

The app starts without a CSV. Upload one via **↑ Upload CSV** in the top bar, or use the preload endpoint for large files already on the server:

```bash
# List available models on server
GET /api/available-models

# Load a named file from data/
POST /api/preload  {"filename": "Large Block Model - xlarge500.csv"}
```

---

## Algorithm Overview

### Stage 0 — CSV Parse (`parser.py`, Polars)
Reads block model, builds 3D grade and density grids. ~1.2s for 10M blocks.

### Stage 1 — Grid Precompute (`precompute_rs`, Rust)
Three independent 3D sliding-window prefix sums (WAG, tonnes, gold, waste) via `rayon::join`. Uses f32 throughout for 2× SIMD throughput. Result cached as `.npy` binary files — subsequent loads take ~0.1s instead of ~1.6s.

### Stage 2 — Z-Start Search (`find_best_z_start_rs`, Rust)
6 candidate Z offsets (0–25m) evaluated in parallel. Picks the offset that maximises total gold above cutoff.

### Stage 3 — DP + JSON (`optimize_all_rs`, Rust)
For each (Z-level × Y-strip), runs the 1D DP recurrence:
```
dp[i] = max(dp[i-1], value[i] + dp[i - STOPE_L - pillar])
```
All ~22,500 strips processed in parallel by Rayon. DP + metric computation + JSON serialisation fused into one `par_iter()` pass. Custom `push_fixed`/`itoa` serialiser: 300 ns → 15 ns per float field.

**Complexity:** O(N_x) per strip — truly linear in deposit length.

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
| `GET` | `/api/blocks/bounds` | World bounds + block count (JSON) |
| `GET` | `/api/export/dxf` | Download stope DXF |
| `GET` | `/api/export/csv` | Download stope CSV report |
| `POST` | `/api/compare` | Compare two cutoff grades |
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

---

## Deployment (Railway)

The app is deployed via Docker on Railway. The `Dockerfile` uses a three-stage build:
1. **Node** — builds the React SPA (`npm run build`)
2. **Rust** — compiles the `rust_core` wheel (`maturin build --release`)
3. **Python** — installs all dependencies + wheel, copies built frontend, runs FastAPI

```bash
# Railway auto-deploys on git push to main
git push origin main
```

Config: `railway.json` — Dockerfile builder, healthcheck at `/api/status`.
