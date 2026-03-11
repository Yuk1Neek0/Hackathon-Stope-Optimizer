# OreVista — Session Changes

## Session 3 — 2026-03-11

### 3D Viewer: Replaced Plotly with React Three Fiber (Three.js)

- Replaced `react-plotly.js` mesh3d chart with a full Three.js scene via `@react-three/fiber` and `@react-three/drei`
- Stopes rendered as instanced meshes (`InstancedMesh`) for high performance — handles 1,000+ stopes at 60fps
- Grade-based color mapping: green (low) → yellow (mid) → red (high grade), normalized to dataset range
- Click detection via Three.js raycasting — accurate and never confused by drag/rotate gestures
- Orbit controls (left drag: rotate, right drag: pan, scroll: zoom) from `@react-three/drei`
- Animated camera fly-in on first load
- Ore body scatter plot (in "Ore Body" / "Both" modes) retained as Plotly scatter3d overlay
- Hover tooltip shows stope ID and head grade on cursor
- Color scale legend retained in bottom-right corner
- Fixed: stale closure bug where first-time stopes were not clickable in Plotly
- Fixed: close button on stope detail modal intermittently blocked by Plotly capture-phase event listeners

### Professional Output Format

- Renamed "WAG" to "Head Grade" throughout UI and backend (industry standard terminology)
- Added centroid world coordinates: Easting, Northing, RL (Reduced Level)
- Added per-stope fields: `contained_oz`, `recovered_oz`, `nsr_per_t`, `level_name`
- Added economic breakdown per stope: gross revenue, royalty, mining/processing/refining/G&A/sustaining costs
- Summary bar now shows: Head Grade, Dilution %, Contained Au (koz), Recovered Au (koz), Ore Mined (Mt), Avg NSR $/t, Total NSR $M

### Stope Detail Modal

- Click any stope (in 3D view or report table row) to open a floating detail panel
- Sections: World Coordinates, Stope Geometry (isometric SVG schematic), Tonnage Breakdown, Grade & Metal Recovery Chain, Economic Waterfall, Fleet Rankings
- Economic waterfall: canvas-drawn horizontal bar chart showing Gross Revenue → deductions → Net NSR
- Fleet Rankings: percentile bars for Head Grade, Total NSR, Contained Au vs all stopes in current run
- Tier classification: Tier 1 (NSR ≥ $5M), Tier 2 ($1–5M), Tier 3 (<$1M)
- Rendered via React Portal to `document.body` to avoid Plotly DOM event interception

### Sidebar Redesign — WAG Mode / NSV Filter

- Toggle between WAG (cutoff grade) and NSV Filter modes with segmented pill control
- WAG mode: amber-tinted panel with cutoff grade slider
- NSV Filter mode: green-tinted panel with dual-handle drag slider for min/max NSV range ($M)
- Economic Parameters (costs, recovery factors) moved to shared section visible in both modes
- Implied Cutoff Grades (Lane's Theory) box always visible: Breakeven, Incremental, Marginal

### Report Table Upgrades

- Column group headers with color coding: coordinates (blue), geometry (purple), tonnage (amber), grade (green), metal (amber), NSR (green)
- Toggle buttons to show/hide column groups; geometry hidden by default
- Summary strip: total stopes, ore Mt, head grade, dilution %, contained koz, recovered koz, avg NSR $/t, total NSR $M
- Click any row to open stope detail modal

### Backend Updates (`optimizer.py`, `reporter.py`, `main.py`)

- `nsv_min_usd` / `nsv_max_usd` parameters added to `EconomicParams`
- NSV filter: exclude stopes outside [nsv_min, nsv_max] range (0 = no limit)
- Each stope dict now includes centroid coordinates, level name, geometry dims, economic breakdown
- Summary report includes `total_recovered_oz`, `avg_nsr_per_t`, `overall_dilution_pct`



## Live Gold Price

- Replaced direct browser API calls (blocked by CORS/SSL) with a backend proxy endpoint `GET /api/gold-price`
- Backend tries 3 sources in order: `metals.live` → `exchangerate.host` → `swissquote`; falls back to $3,300 if all fail
- Frontend calls `/api/gold-price` instead of external URLs — no more CORS errors
- Added `useRef` tracking so the live price auto-syncs into the Cost panel only when the user hasn't manually overridden it
- "sync to live" button resets the override and re-syncs

## Economic Parameters

### New parameters added
| Parameter | Default | Industry range |
|---|---|---|
| Dilution Factor | 15% | 10–25% — waste rock mixed with ore at stope walls |
| Mining Recovery | 90% | 85–95% — fraction of ore tonnes actually extracted |

### Updated defaults to 2026 industry benchmarks
| Parameter | Old | New |
|---|---|---|
| Gold Price | $3,200/oz | $5,200/oz (live) |
| Mining Cost | $25/t | $50/t |
| Processing Cost | $15/t | $18/t |
| Refining + Transport | $10/oz | $20/oz |
| Cutoff Grade default | 10.0 g/t | 3.0 g/t |
| Cutoff slider range | 1–20 g/t | 0.5–8 g/t |

### NSV formula updated
Dilution and mining recovery now factor into NSV calculation:
```
effective_gold_oz = gold_oz × (1 - dilution) × mining_recovery
mined_tonnes      = total_tonnes × mining_recovery
NSV = (effective_gold_oz × met_recovery × price × (1-royalty))
    - mined_tonnes × (mining_cost + processing_cost)
    - recovered_oz × refining_cost
```

### Implied breakeven COG updated
Formula now accounts for dilution and mining recovery factors.

### Hints added to each field
Each cost/recovery input shows a grey hint line with the real-world typical range.

## NSV Filter behaviour fix

- **Root cause**: WAG cutoff was still applied before NSV filter, so stopes at grade < cutoff were never evaluated for profitability
- **Fix**: when NSV filter is enabled, cutoff is set to 0 internally so all positions are evaluated — only NSV > 0 determines selection
- **Auto-rerun**: toggling the NSV Filter checkbox now immediately reruns the optimization (if a previous run exists), no need to click "Run Optimization" again

## Gold price input validation fix

- Changed `step={10}` to `step={1}` on the gold price field — previously rejected non-multiples of 10 (e.g. live price $5,202.56)

## Block Model Upload

### Backend — `POST /api/upload`
- Accepts CSV file upload, rebuilds all WAG/tonnes/gold/waste grids in-place
- Returns `{ ok, filename, load_time_s, grid_shape }`
- `GET /api/status` now includes `processing` and `filename` fields

### Backend — `parser.py` rewritten
- **Auto-detects** grid origin, cell size, and dimensions from any uploaded CSV
- No longer hardcoded to the hackathon dataset's specific coordinates
- Supports any block model with columns: `XC, YC, ZC, AU, DENSITY`
- Tries `skiprows=3,2,1,0` automatically to handle different header formats
- `load_block_model_from_bytes()` added for upload endpoint

### Frontend — Upload UI
- "↑ Upload CSV" button in topbar opens a modal overlay
- Drag-and-drop or click-to-browse file picker
- Shows spinner while processing, error message on failure
- After upload: status pill shows `⏳ Processing…` then `✓ <filename>` when ready
- Previous stope results cleared on upload

## Compare Scenarios — major upgrade

### Per-scenario economic parameters
- Each scenario (A and B) now has its own independent economic parameter panel
- Fields: Gold Price, Mining Cost, Processing Cost, Refining+Transport, Met. Recovery, Royalty, Dilution Factor, Mining Recovery
- Initialized with live gold price from App

### More metrics in results table
Metrics grouped into sections: **Geometry**, **Grade**, **Economics**, **Meta**

Added:
- Mining Levels
- Clean Ore Tonnes
- Waste Tonnes
- **Total NSV (USD)** — profit after all costs

### Backend updated
- `CompareRequest` now accepts `economics_a` and `economics_b` independently
- Each scenario runs with its own economic assumptions

## Algorithm explanation (informational)
- 1D DP is used per Y-strip because `STOPE_T = 1 block` in Y — stopes at different Y positions never overlap, making each Y-strip fully independent
- Only the X-axis has the non-overlapping constraint (4-block stope + pillar gap), which is solved optimally with O(nx) DP
