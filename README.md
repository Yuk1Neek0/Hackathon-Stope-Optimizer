# OreVista — Underground Stope Shape Optimizer

A full-stack web application for optimizing underground gold mine stope shapes using 3D prefix-sum sliding windows and dynamic programming.

Built for **Hackathon 2026**.

---

## What It Does

Given a block model CSV (XYZ grid with gold grade and density per block), OreVista finds the set of fixed-size stopes that maximises recovered gold — while respecting minimum pillar widths and Z-level alignment rules.

**Key features:**
- 3D WAG (weighted average grade) grid pre-computed at startup — all subsequent queries are sub-millisecond
- Two cutoff methods: **WAG Mode** (grade threshold) and **NSV Filter** (full economic profit filter)
- Interactive 3D viewer with ore body overlay (Plotly)
- Grade–Tonnage sensitivity curve
- DXF and CSV export
- Lane's three cutoff grades computed live from economic parameters

---

## Project Structure

```
stope-optimizer/
├── backend/
│   ├── main.py          # FastAPI app, endpoints, startup logic
│   ├── optimizer.py     # 3D prefix-sum + 1D DP algorithm
│   ├── parser.py        # Block model CSV loader
│   ├── exporter.py      # DXF export
│   ├── reporter.py      # CSV report generator
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── components/
│   │       ├── ParameterPanel.jsx   # Sidebar controls
│   │       ├── StopViewer3D.jsx     # 3D Plotly viewer
│   │       ├── ReportTable.jsx      # Stope results table
│   │       └── GradeTonnageCurve.jsx
│   ├── package.json
│   └── vite.config.js
├── data/
│   └── Hackathon 2026 - Block Model.csv   # place your block model here
└── start.bat            # Windows one-click launcher
```

---

## Requirements

| Tool | Version |
|------|---------|
| Python | 3.10 or newer |
| Node.js | 18 or newer |
| npm | 9 or newer |

---

## Setup

### 1. Clone the repository

```bash
git clone https://github.com/your-username/stope-optimizer.git
cd stope-optimizer
```

### 2. Place the block model

Copy `Hackathon 2026 - Block Model.csv` into the `data/` folder:

```
stope-optimizer/
└── data/
    └── Hackathon 2026 - Block Model.csv
```

The CSV must have at least these columns: `X`, `Y`, `Z`, `AU` (gold grade in g/t), `DENSITY` (t/m³). The first 3 rows are header/metadata and are skipped automatically.

### 3. Install backend dependencies

```bash
cd backend
pip install -r requirements.txt
```

> Tip: use a virtual environment to keep dependencies isolated:
> ```bash
> python -m venv venv
> venv\Scripts\activate      # Windows
> source venv/bin/activate   # macOS / Linux
> pip install -r requirements.txt
> ```

### 4. Install frontend dependencies

```bash
cd ../frontend
npm install
```

---

## Running the App

### Option A — Windows one-click

Double-click **`start.bat`** in the `stope-optimizer/` folder. It will:
1. Start the FastAPI backend on port 8000
2. Start the Vite frontend on port 5173
3. Open two terminal windows

Then open **http://localhost:5173** in your browser.

### Option B — Manual (any OS)

Open two terminals:

**Terminal 1 — Backend**
```bash
cd backend
uvicorn main:app --port 8000
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm run dev
```

Then open **http://localhost:5173**.

---

## How to Use

1. **Wait for startup** — the backend loads and pre-computes the WAG grid on first launch (~3–5 seconds). The status bar shows "Model loaded".

2. **Choose a cutoff method** in the sidebar:
   - **WAG Mode** — enter a grade cutoff (g/t). Stopes with weighted average grade ≥ cutoff are included.
   - **NSV Filter** — stopes are included only if Net Smelter Value > 0 (fully profit-based). Adjust gold price and cost parameters as needed.

3. **Adjust economic parameters** — gold price, mining cost, processing cost, recovery factors, etc. These affect both the NSV filter and the implied cutoff grade display.

4. **Set stope layout options** — minimum pillar width between stopes, and Z level start offset.

5. **Click ▶ Run Optimization** — results appear in under 1 second.

6. **Explore results** across four tabs:
   - **3D View** — interactive stope viewer. Toggle between Stopes / Ore Body / Both.
   - **Report** — sortable table of all selected stopes with grade, tonnes, gold oz.
   - **Compare** — side-by-side comparison of two cutoff grades.
   - **Grade–Tonnage** — sensitivity curve showing how cutoff affects resource size and grade.

7. **Export** — download results as DXF (CAD-compatible) or CSV.

---

## Algorithm Overview

### Pre-computation (startup, ~3 s)

1. Parse block model CSV → 3D numpy arrays: `grade[x, y, z]`, `density[x, y, z]`
2. Compute 3D prefix sums for grade×density and density separately
3. Use sliding window (O(n)) to compute `wag_grid[x, y, z]` — the weighted average grade of the stope whose bottom-left corner is at (x, y, z)

### Optimization (per request, < 1 s)

Each Z-level and Y-strip is independent (stope thickness Y = 1 block). For each (y, z) combination:

1. Filter `wag_grid[:, y, z]` by cutoff → value array
2. Run 1D DP: `dp[i] = max(dp[i-1], dp[i - step] + value[i-1])` where `step = stope_length + pillar`
3. Backtrack to recover selected stope positions
4. Combine across all strips → final stope list

**Time complexity:** O(n) pre-computation, O(n) per request
**Space:** ~33 MB for pre-computed grids (float32)

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/optimize` | Run optimization, returns stopes + summary |
| `GET` | `/api/export/dxf` | Download DXF file |
| `GET` | `/api/export/csv` | Download CSV report |
| `POST` | `/api/compare` | Compare two cutoff grades |
| `GET` | `/api/blocks` | Raw block model for 3D overlay |
| `GET` | `/api/grade-tonnage` | Grade–tonnage curve data |
| `GET` | `/api/status` | Health check |
| `POST` | `/api/upload` | Upload a custom block model CSV |

---

## Troubleshooting

**Backend won't start — "No such file: Block Model.csv"**
Make sure the CSV is in `data/` with the exact filename `Hackathon 2026 - Block Model.csv`.

**Frontend shows "No data" or blank charts**
Check that the backend is running on port 8000. The frontend proxies all `/api` requests there.

**Slow first load**
The WAG grid pre-computation takes 3–5 seconds. Subsequent optimize calls are fast.

**`pip install` fails on numpy/pandas**
Try upgrading pip first: `python -m pip install --upgrade pip`

**Port already in use**
Change the backend port: `uvicorn main:app --port 8001` and update `frontend/vite.config.js` target to match.
