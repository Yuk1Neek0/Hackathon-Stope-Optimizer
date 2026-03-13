# OreVista — Workflow: Dataset Upload → Stope Generation

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          TWO ENTRY PATHS                                    │
│                                                                             │
│  Browser Upload                    Server Preload                           │
│  POST /api/upload                  POST /api/preload                        │
│  (small files, <100 MB)            (large files, e.g. 1.77 GB XXL)          │
└──────────────┬──────────────────────────────┬──────────────────────────────┘
               │                              │
               ▼                              ▼
```

---

## Stage 1 — CSV Parse  (`parser.py`)

**Input:** Raw CSV bytes (upload) or file path (preload)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Polars read_csv()  [multi-threaded internally]                             │
│  • Skip 3 metadata header rows                                              │
│  • Infer schema from first 10,000 rows                                      │
│  • Auto-retry with skip=2,1,0 if required columns missing                  │
│  • Required columns: XC, YC, ZC, AU, DENSITY (case-insensitive)            │
│                                                                             │
│  Output: Polars DataFrame — columnar layout, minimal peak memory            │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Why Polars?** ~8–10× faster than pandas at scale; lazy string parsing; no Python GIL contention for I/O.

---

## Stage 2 — Grid Construction  (`parser.py` → `rust_core.build_grids_rs`)

**Input:** DataFrame with XC, YC, ZC, AU, DENSITY columns

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Polars .to_numpy()  → 5 contiguous float64 arrays (xv, yv, zv, au, dn)   │
│                                                                             │
│  Rust build_grids_rs  [Rayon parallel]                                      │
│  ┌──────────────────────────────────────────────────────────┐              │
│  │  1. Min/max per axis       — parallel reduce             │              │
│  │  2. Cell size detection    — rayon::join (x, y, z)       │              │
│  │     • par_sort_unstable + min positive gap               │              │
│  │  3. Flat index computation — par_iter() over all rows    │              │
│  │  4. Scatter into grid      — sequential O(n) writes      │              │
│  └──────────────────────────────────────────────────────────┘              │
│                                                                             │
│  Output: grade_grid[nx, ny, nz]  density_grid[nx, ny, nz]  (float32)      │
│          x_coords[nx]  y_coords[ny]  z_coords[nz]  (float64)               │
└─────────────────────────────────────────────────────────────────────────────┘
```

Grid shape example (hackathon dataset):  `(106, 170, 95)` → ~1.7 M cells × 4 bytes × 2 grids = **13 MB**

---

## Stage 3 — Precompute  (`optimizer.py` → `rust_core.precompute_rs`)

**Input:** grade_grid, density_grid  (float32, shape `[nx, ny, nz]`)

**Goal:** For every valid stope window position, compute the 5 aggregate metrics a single time — queries against cutoff grade are then instant re-filters.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Rust precompute_rs  [Rayon parallel]                                       │
│                                                                             │
│  Intermediate arrays (computed once):                                       │
│    gd[i]  = grade[i] × density[i]    (grade-density product)               │
│    d[i]   = density[i]                                                      │
│    wd[i]  = density[i] if grade[i]≤0 else 0  (waste density)               │
│                                                                             │
│  Three sliding-window sums — rayon::join (true 3-way parallel):            │
│  ┌─────────────────────────────────────────────────────────┐               │
│  │  slide_x(gd)  → sum_gd    window (STOPE_L=4, 1, 6)     │               │
│  │  slide_y(d)   → sum_d     each axis uses par_chunks_mut │               │
│  │  slide_z(wd)  → sum_wd    over independent strips       │               │
│  └─────────────────────────────────────────────────────────┘               │
│                                                                             │
│  Parallel derivation (par_iter_mut zip over 5 output vectors):             │
│    WAG        = sum_gd / sum_d             (g/t weighted-average grade)    │
│    tonnes     = sum_d  × vol_per_block     (total stope mass, tonnes)      │
│    gold       = sum_gd × vol_per_block     (total gold content, grams)     │
│    avg_density= sum_d  / n_blocks          (mean density, t/m³)            │
│    waste      = sum_wd × vol_per_block     (waste mass, tonnes)            │
│                                                                             │
│  Output shape: (nx-L+1, ny-T+1, nz-H+1) = (103, 170, 89)                 │
│  5 grids × ~1.2 M positions × 4 bytes = ~25 MB total                      │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Cache:** On first run, grids are saved as `.npy` binary files beside the CSV. On restart, cache is loaded in ~0.1 s (vs ~0.4–1.6 s to recompute).

**Stope dimensions (fixed):**

| Axis | Direction | Blocks | Metres |
|---|---|---|---|
| L | X / Easting | 4 | 20 m |
| T | Y / Northing | 1 | 5 m |
| H | Z / Elevation | 6 | 30 m |

---

## Stage 4 — Optimize  (`POST /api/optimize`)

**Input:** cutoff_grade, z_start (optional), pillar_blocks, economic params

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Step 4a — Z-start Selection                                                │
│  ─────────────────────────────                                              │
│  If z_start not specified, try all 6 offsets (0–5) in parallel:            │
│    find_best_z_start_rs  — Rayon par_iter over 6 offsets                   │
│    Score = Σ gold at WAG-grid Z-level positions for this offset            │
│    Return offset with maximum gold                                          │
│                                                                             │
│  All stopes on a level share the same bottom elevation:                     │
│    level Z indices = z_start, z_start+6, z_start+12, ...                  │
└─────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Step 4b — DP Selection (fused inside optimize_all_rs)                     │
│  ──────────────────────────────────────────────────────                     │
│  For each (yi, zi) strip — Rayon par_iter over all ny_w × n_levels strips: │
│                                                                             │
│    Transpose wag/gold grids to (ny, nz, nx) upfront                        │
│    → wag_t[yi, zi, 0..nx] is contiguous (stride = 4 bytes)                │
│    → hardware prefetch works; L1/L2 cache stays hot                        │
│                                                                             │
│  1D DP recurrence on each strip (dp_strip_1d):                             │
│    step = STOPE_L + pillar_blocks  (e.g. 4+1 = 5 blocks)                  │
│                                                                             │
│    dp[i] = max(dp[i-1],                    ← skip position i-1            │
│               dp[max(0, i-step)] + gold[i-1])  ← take stope at i-1       │
│    take only when wag[i-1] >= cutoff                                       │
│                                                                             │
│    Backtrack dp[] to recover selected xi indices                            │
│                                                                             │
│  Result: selected stope positions [(xi, yi, zi), ...]                      │
└─────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Step 4c — Metrics Computation (fused, per stope, inside par_iter)         │
│  ─────────────────────────────────────────────────────────────────          │
│  For each selected (xi, yi, zi):                                            │
│    tonnes     = tonnes_grid[xi, yi, zi]                                    │
│    gold_g     = gold_grid  [xi, yi, zi]                                    │
│    waste      = waste_grid [xi, yi, zi]                                    │
│    avg_density= avgden_grid[xi, yi, zi]                                    │
│    wag        = wag_grid   [xi, yi, zi]                                    │
│                                                                             │
│  Coordinates:                                                               │
│    x_min/max = x_coords[xi] ± half_cell                                    │
│    y_min/max = y_coords[yi] ± half_cell                                    │
│    z_min/max = z_coords[zi] ± half_cell                                    │
│                                                                             │
│  Economics (NSV = Net Smelter Value):                                       │
│    gold_oz      = gold_g / 31.1035                                         │
│    effective_oz = gold_oz × (1−dilution) × mine_rec                        │
│    payable_oz   = effective_oz × met_rec × payable_pct                     │
│    gross_rev    = payable_oz × gold_price                                  │
│    NSV          = gross_rev × (1−royalty)                                  │
│                 − tonnes × (mining + processing + G&A + sustaining)        │
│                 − payable_oz × refining_cost                               │
│    NSR/t        = NSV / tonnes                                              │
│                                                                             │
│  Optional NSV filter (use_nsv_filter):                                      │
│    drop stopes where NSV < nsv_min or NSV > nsv_max                        │
└─────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Step 4d — Summary Aggregation  (Rust par_iter reduction)                  │
│  ─────────────────────────────────────────────────────────                  │
│    Total tonnes, gold oz, NSV, waste                                        │
│    Average grade, NSR/t                                                    │
│    Max grade                                                                │
│    Overall dilution %                                                       │
│    Unique mining levels (distinct Z elevations)                             │
└─────────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Step 4e — JSON Serialisation  (Rust par_chunks parallel)                  │
│  ────────────────────────────────────────────────────────                   │
│  stopes.par_chunks(1_000):                                                  │
│    Each chunk → 1 String pre-allocated at ~650 KB                          │
│    push_fixed() for floats: integer arithmetic + itoa (~10 ns/call)        │
│    No HeapAlloc contention (370 chunks vs 370K individual allocs)          │
│                                                                             │
│  Assemble final response:                                                   │
│    {"stopes":[...all chunks concatenated...], "summary":{...}}             │
│    → PyBytes returned directly to FastAPI                                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## End-to-End Data Flow

```
CSV file
  │
  │  Polars read_csv()  (multi-threaded I/O + parse)
  ▼
DataFrame [rows × 5 columns]
  │
  │  .to_numpy() × 5
  ▼
xv[], yv[], zv[], au[], dn[]  (float64)
  │
  │  build_grids_rs  (Rayon: min/max + cell-size + index + scatter)
  ▼
grade_grid[nx,ny,nz]  density_grid[nx,ny,nz]   ← stored in _state
  │
  │  precompute_rs  (Rayon: 3 sliding sums + 5-grid derivation)
  ▼
wag[nx-L, ny-T, nz-H]  tonnes  gold  waste  avgden  ← stored in _state
  │
  │  (cached to .npy — next startup loads in 0.1s)
  │
  │  Per optimize request:
  ▼
find_best_z_start_rs  (Rayon: 6 offsets in parallel)
  │
  ▼
optimize_all_rs  (Rayon: par_iter over all (yi,zi) strips)
  │  ├─ transpose wag/gold → (ny,nz,nx) for cache-friendly strips
  │  ├─ dp_strip_1d: O(nx) DP per strip
  │  ├─ metrics + NSV per stope
  │  └─ par_chunks JSON build
  ▼
JSON bytes  →  FastAPI Response  →  Browser
```

---

## Timing Budget (XLarge, 370K stopes, 1 g/t cutoff)

| Stage | Time | Notes |
|---|---|---|
| CSV parse (Polars) | ~3–5 s | 1.77 GB file, multi-threaded |
| Grid construction (Rust) | ~0.5 s | parallel sort + scatter |
| Precompute (Rust) | ~0.4 s | cached → **0.05 s** on repeat |
| Z-start selection | ~2 ms | 6 offsets × Rayon |
| DP selection | ~50–100 ms | cache-friendly strips, all cores |
| Metrics + JSON | ~200–400 ms | par_chunks(1000) |
| **Total (optimize only)** | **~350 ms** | after grids are loaded |
| **Total (cold load + optimize)** | **~9 s** | including CSV parse |
| **Total (warm cache + optimize)** | **~400 ms** | .npy cache hit |
