# OreVista — Technical Notes

## 1. Parallel Optimization with `ThreadPoolExecutor`

### Why threading works here

Python has a Global Interpreter Lock (GIL) that normally prevents true parallel execution of Python bytecode across threads. However, **NumPy releases the GIL** during its internal C-level array operations (`cumsum`, array indexing, arithmetic). This means threads running NumPy code execute truly in parallel on multiple CPU cores — no GIL contention.

Our optimizer is almost entirely NumPy operations, so `ThreadPoolExecutor` gives real multi-core speedup without the overhead of `multiprocessing` (which would require pickling large arrays across process boundaries).

### Shared thread pool

```python
# optimizer.py
import os
from concurrent.futures import ThreadPoolExecutor, as_completed

_POOL = ThreadPoolExecutor(max_workers=os.cpu_count() or 4)
```

A single pool is created at module import time and shared across all requests. This avoids the latency of spawning threads on every API call. On the hackathon machine (20 CPUs), `max_workers=20`.

---

### Parallelisation point 1: `precompute()` — sliding window sums

The `precompute` step builds stope-level WAG, tonnes, gold, and waste grids by applying a 4×1×6 sliding window sum over the block model. Three independent arrays need the same operation:

| Array | Purpose |
|---|---|
| `gd = grade × density` | numerator for WAG |
| `d = density` | denominator for WAG + tonnes |
| `waste_d = density where grade=0` | waste tonnes |

**Before (serial):**
```python
sum_gd = _sliding_sum(gd, STOPE_L, STOPE_T, STOPE_H)   # sequential
sum_d  = _sliding_sum(d,  STOPE_L, STOPE_T, STOPE_H)
sum_wd = _sliding_sum(waste_d, STOPE_L, STOPE_T, STOPE_H)
```

**After (parallel):**
```python
futures = {
    _POOL.submit(_sliding_sum, gd,      STOPE_L, STOPE_T, STOPE_H): "gd",
    _POOL.submit(_sliding_sum, d,       STOPE_L, STOPE_T, STOPE_H): "d",
    _POOL.submit(_sliding_sum, waste_d, STOPE_L, STOPE_T, STOPE_H): "wd",
}
results = {}
for fut in as_completed(futures):
    results[futures[fut]] = fut.result()
sum_gd, sum_d, sum_wd = results["gd"], results["d"], results["wd"]
```

All three `cumsum` chains run simultaneously. Speedup ≈ 3× on this step.

---

### Parallelisation point 2: `find_best_z_start()` — Z-offset search

The hackathon rules require all stopes on the same mining level to share the same bottom Z elevation. We try all 6 possible starting offsets (0–5 blocks = 0–25 m) and pick the one that captures the most gold.

**Before (serial):**
```python
for start in range(STOPE_H):   # STOPE_H = 6
    g = _total_gold_for_start(gold_grid, wag_grid, cutoff, start)
    if g > best_gold:
        best_gold, best_start = g, start
```

**After (parallel):**
```python
futures = {
    _POOL.submit(_total_gold_for_start, gold_grid, wag_grid, cutoff, start): start
    for start in range(STOPE_H)
}
best_gold, best_start = -1.0, 0
for fut in as_completed(futures):
    start = futures[fut]
    g = fut.result()
    if g > best_gold:
        best_gold, best_start = g, start
```

All 6 trials run simultaneously. On large grids, each trial iterates over millions of array elements — meaningful parallelism.

---

### Parallelisation point 3: `extract_stopes()` — DP per strip (biggest win)

This is the core loop. After fixing the Z level, the algorithm runs an **exact 1D dynamic programming** pass along the X axis for every (Z-level × Y-strip) combination. Each strip is completely independent of all others — a textbook embarrassingly parallel problem.

**Structure of the work:**

```
For each Z level (z_start, z_start+6, z_start+12, ...):   ← ~33 levels for large model
  For each Y strip (0, 1, 2, ..., NY-1):                   ← 60 strips
    Run _dp_1d() on the X row → list of selected stope positions
```

Total jobs for the large model: 33 levels × 60 strips = **1,980 independent tasks**.

**Before (serial nested loops):**
```python
for zi in range(z_start, nz_w, STOPE_H):
    for yi in range(wag_grid.shape[1]):
        selected_xis = _dp_1d(wag_row, gold_row, cutoff_grade, STOPE_L, pillar=pillar_blocks)
        # ... build stope dict for each xi
```

**After (parallel worker tasks):**
```python
def _process_strip(zi, yi) -> list[dict]:
    # Run DP on this strip and return list of stope dicts
    selected = _dp_1d(wag_row, gold_row, cutoff_grade, STOPE_L, pillar=pillar_blocks)
    results = []
    for xi in selected:
        # compute all stope metrics and append dict
        results.append({ ... "_sort_key": (zi, yi, xi) })
    return results

# Submit all jobs at once
futures_list = [
    _POOL.submit(_process_strip, zi, yi)
    for zi in level_zis
    for yi in range(ny_w)
]

# Collect, sort, assign IDs
all_stopes = []
for fut in futures_list:
    all_stopes.extend(fut.result())

all_stopes.sort(key=lambda s: s["_sort_key"])   # restore deterministic order
```

A `_sort_key = (zi, yi, xi)` is embedded in each stope dict so that after parallel collection (which completes in arbitrary order) the final list can be sorted back into the same deterministic order as the serial version. The key is removed before returning.

---

### Benchmark results

Measured on a 20-core machine:

| Dataset | Grid | Before | After | Speedup |
|---|---|---|---|---|
| Hackathon original | 88×152×91 | 0.18 s | 0.14 s | 1.3× |
| Medium synthetic | 200×40×120 | 0.66 s | 0.27 s | 2.4× |
| Large synthetic | 300×60×200 | 2.52 s | 1.07 s | **2.4×** |

The speedup is sub-linear (not 20×) because:
- The GIL is still held for pure Python code (dict building, list appending)
- Thread scheduling overhead on very short tasks
- Memory bandwidth saturation on large arrays

For even larger datasets, switching the per-strip DP loop body to NumPy vectorisation or Numba JIT would provide the next order-of-magnitude improvement.

---

## 2. Large Block Model Generator

### Why we built it

The judges stated the test dataset will be significantly larger than the provided hackathon CSV (97K blocks, 5.2 MB). We built a synthetic generator that produces datasets up to **3.6 million blocks (170 MB)** with grade statistics matching the real dataset.

### Real dataset characteristics (reverse-engineered)

| Metric | Hackathon dataset | Our generator (large) |
|---|---|---|
| Blocks | 97,250 | 3,600,000 |
| Grid (NX×NY×NZ) | 88×152×91 | 300×60×200 |
| Cell size | 5 m cube | 5 m cube |
| Grade min | 0.22 g/t | 2.3 g/t |
| Grade mean | 9.48 g/t | 10.45 g/t |
| Grade median | 9.81 g/t | 9.36 g/t |
| Grade max | 22.85 g/t | 25.0 g/t |
| Blocks ≥ 10 g/t | 48.5% | 44.4% |
| File size | 5.2 MB | 170 MB |

### Spatial correlation model

Real gold deposits are not random — grades are spatially correlated (nearby blocks have similar grades). We model this with:

1. **Coarse random field**: Generate a `(NX/4) × (NY/4) × (NZ/4)` array of standard normal values
2. **Gaussian blur**: Apply `scipy.ndimage.gaussian_filter` with `sigma=3` voxels. At 1/4 resolution, this gives a correlation length of `3 × 4 × 5m = 60 m` — consistent with real variogram ranges (50–150 m)
3. **Upsample**: `scipy.ndimage.zoom` with bilinear interpolation back to full grid
4. **Normalise**: Zero-mean, unit-variance so the log-normal transform is consistent
5. **Log-normal transform**: `grade = clip(exp(field × 0.45 + 2.25), 0.2, 25.0)`
   - The constants 0.45 and 2.25 were tuned to match: median ≈ `exp(2.25) ≈ 9.5 g/t`, std ≈ 45% of mean

```python
# core grade generation (optimizer.py)
lx, ly, lz = NX // 4, NY // 4, NZ // 4
raw     = rng.standard_normal((lx, ly, lz)).astype(np.float32)
blurred = gaussian_filter(raw, sigma=(3, 3, 3), mode='wrap')
field   = zoom(blurred, (NX / lx, NY / ly, NZ / lz), order=1)
field   = (field - field.mean()) / (field.std() + 1e-8)
grade   = np.exp(field * 0.45 + 2.25).astype(np.float32)
grade   = np.clip(grade, 0.2, 25.0)
```

### Density model

Density is weakly correlated with grade (sulfide-bearing ore is denser):

```python
base  = rng.uniform(2.65, 2.75, size=(NX, NY, NZ))   # host rock
bonus = clip(grade × 0.003, 0, 0.35)                  # +0.003 t/m³ per g/t
density = base + bonus                                 # range: 2.65–2.82 t/m³
```

### Output CSV format

Identical to the hackathon dataset — the parser requires no changes:

```
Model Origin,4500,3600,-600
Cell Sizes,5,5,5
Number of Cells,300,60,200
IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY
1,4502.5,3602.5,-597.5,5,5,5,8.234567,2.71
...
```

### Usage

```bash
cd data/

# Small  — 288K blocks, ~14 MB, generates in ~0.5s
python generate_large_block_model.py --size small

# Medium — 960K blocks, ~46 MB, generates in ~2s
python generate_large_block_model.py --size medium

# Large  — 3.6M blocks, ~170 MB, generates in ~7s
python generate_large_block_model.py --size large

# Custom seed for reproducibility
python generate_large_block_model.py --size large --seed 123
```

### Adding a custom size

Edit `SIZES` in [generate_large_block_model.py](../data/generate_large_block_model.py):

```python
SIZES = {
    "small":  dict(NX=120, NY=30,  NZ=80,  tag="small"),
    "medium": dict(NX=200, NY=40,  NZ=120, tag="medium"),
    "large":  dict(NX=300, NY=60,  NZ=200, tag="large"),
    "xlarge": dict(NX=500, NY=80,  NZ=300, tag="xlarge"),  # ~12M blocks
}
```

---

## 3. Ore Body Viewer — Block Subsampling

The 3D ore body overlay (`/api/blocks`) returns individual block centroids as a point cloud. For large models, returning all blocks would overwhelm the browser (3.6M points = ~500 MB JSON).

The backend caps the response at **200,000 points** via random subsampling:

```python
MAX_BLOCKS = 200_000

xi, yi, zi = np.where(g >= min_grade)
total = len(xi)

if total > MAX_BLOCKS:
    rng = np.random.default_rng(42)
    idx = rng.choice(total, MAX_BLOCKS, replace=False)
    xi, yi, zi = xi[idx], yi[idx], zi[idx]

return {
    "count":    total,        # true total (shown in UI)
    "rendered": len(xi),      # actual points sent
    ...
}
```

The fixed seed (`42`) ensures the same subsample is returned on every request for the same model, preventing flickering when the user re-opens the ore body view. The UI shows `"200,000 / 1,597,891 blocks (sampled)"` when subsampling is active.
