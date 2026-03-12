# OreVista — Technical Notes

## 1. Optimization Pipeline Overview

The stope optimizer runs four sequential stages. All computationally heavy work is implemented in Rust (compiled via PyO3/maturin) and parallelised with Rayon. A Python/NumPy fallback is still available for comparison.

```
Block model CSV
      │
      ▼
[Stage 1] precompute_rs        — sliding window sums → WAG / tonnes / gold / waste grids
      │
      ▼
[Stage 2] find_best_z_start_rs — 6-way parallel gold estimation → optimal Z offset
      │
      ▼
[Stage 3] optimize_all_rs      — fused DP selection + metrics + JSON (single Rayon pass)
      │
      ▼
JSON response to browser
```

---

## 2. Stage 1 — Grid Precomputation (`precompute_rs`)

### What it computes

The optimizer needs four derived grids in "stope space" (one value per possible stope position):

| Grid | Formula | Purpose |
|---|---|---|
| `wag_grid` | `Σ(grade × density) / Σ density` over stope footprint | Weighted average grade (WAG) |
| `gold_grid` | `Σ grade × density × vol` | Total gold in stope (oz) |
| `tonnes_grid` | `Σ density × vol` | Total ore tonnes |
| `waste_grid` | `Σ density × vol` (waste blocks only) | Dilution mass |

Each is a 3D sliding window sum over a `STOPE_L × STOPE_T × STOPE_H = 4 × 1 × 6` block footprint.

### Implementation

Sliding window sums decompose as separable 1D prefix-sum passes along each axis. The three base arrays (`gd = grade × density`, `d = density`, `wd = waste density`) are independent, so all three can run in parallel:

```rust
// rust_core/src/lib.rs — precompute_rs (simplified)
rayon::join(
    || sliding_sum_3d(&gd, STOPE_L, STOPE_T, STOPE_H),   // → sum_gd
    || rayon::join(
        || sliding_sum_3d(&d,  STOPE_L, STOPE_T, STOPE_H),  // → sum_d
        || sliding_sum_3d(&wd, STOPE_L, STOPE_T, STOPE_H),  // → sum_wd
    ),
);
```

`rayon::join` forks the work across Rayon's thread pool; on a 20-core machine all three prefix-sum chains execute simultaneously. Within each `sliding_sum_3d`, the X-axis pass is itself parallelised with `par_iter()` over rows.

---

## 3. Stage 2 — Z-Start Selection (`find_best_z_start_rs`)

### The problem

Mining levels must be aligned: all stopes on a given level share the same bottom Z elevation. Because the block grid is 5 m × 5 m × 5 m and stopes are 6 blocks (30 m) tall, there are exactly 6 possible starting offsets (0–5 blocks = 0–25 m). The wrong offset can miss entire grade envelopes.

### Algorithm

For each of the 6 candidate offsets, sum the gold captured by all above-cutoff stopes:

```rust
// Evaluate all 6 offsets in parallel
let gold_by_start: Vec<f64> = (0..STOPE_H)
    .into_par_iter()
    .map(|z_start| total_gold_for_start(&gold_grid, &wag_grid, cutoff, z_start))
    .collect();

let best_start = gold_by_start
    .iter()
    .enumerate()
    .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
    .map(|(i, _)| i)
    .unwrap_or(0);
```

On large grids (9M blocks) each trial iterates over ~1.5M stope positions — meaningful work that benefits from true parallelism.

---

## 4. Stage 3 — DP Selection + Metrics + JSON (`optimize_all_rs`)

This is the primary computation stage and the largest single optimization. It fuses three previously separate passes into one.

### 4.1 The DP algorithm

After fixing the Z offset, the problem reduces to a set of independent **1D exact dynamic programming** problems — one per (Z-level × Y-strip) combination.

For a single strip of N stope positions along X:

```
dp[i] = max gold reachable considering positions 0..i

Recurrence:
  dp[i] = max(
    dp[i-1],                              // skip position i
    value[i] + dp[i - STOPE_L - pillar]  // take position i (with pillar gap)
  )
```

This is O(N) per strip. The strips are embarrassingly parallel — a strip depends only on its own `dp` array, shared only for reads of `wag_grid` and `gold_grid`.

### 4.2 Fused single Rayon pass

The `optimize_all_rs` function enumerates all (zi, yi) strips, runs DP on each, immediately computes stope metrics, and formats JSON — all within a single `par_iter().map().collect()`:

```rust
// Conceptual structure (simplified from lib.rs)
let strip_results: Vec<Vec<StopeRecord>> = level_zis
    .par_iter()
    .flat_map(|&zi| {
        (0..ny).into_par_iter().map(move |yi| {
            let selected_xis = dp_1d(&wag_row, &gold_row, cutoff, STOPE_L, pillar);
            selected_xis.iter().map(|&xi| {
                StopeRecord {
                    wag:    wag_grid[[xi, yi, zi]],
                    gold:   gold_grid[[xi, yi, zi]] * GOLD_CONVERSION,
                    tonnes: tonnes_grid[[xi, yi, zi]],
                    // ... all metrics computed here
                }
            }).collect()
        })
    })
    .collect();
```

**Why this matters:** The previous two-step approach (Python calls `dp_all_strips_rs` → gets back 3 numpy index arrays → calls `build_stopes_json_rs`) required allocating ~3 × 1.2 MB intermediate arrays and two Python↔Rust boundary crossings. The fused path eliminates both.

### 4.3 Parallel summary reduction

After collecting all stope records, eight aggregate fields (total gold, NPV, ore tonnes, etc.) are reduced in parallel:

```rust
let summary = stopes.par_iter().reduce(
    || Summary::zero(),
    |a, b| Summary {
        total_gold:   a.total_gold   + b.total_gold,
        total_npv:    a.total_npv    + b.total_npv,
        total_tonnes: a.total_tonnes + b.total_tonnes,
        // ... 5 more fields
    },
);
```

Rayon's `reduce` splits the iterator into chunks, reduces each chunk on a separate thread, then combines results — O(N/threads) work per thread.

---

## 5. Fast JSON Serialization (`push_fixed` + `itoa`)

### The bottleneck

The initial Rust JSON builder used Rust's standard `write!` format macro for floating-point output:

```rust
write!(out, "{:.2}", value)  // slow: Grisu3/Dragon4 algorithm, ~300 ns/call
```

With ~370,000 stopes × ~20 float fields = **7.4 million `write!` calls**, this added ~900 ms to every large-model run — more than the DP computation itself.

### The fix: integer arithmetic + `itoa`

```rust
/// Format `v` as a decimal with `dp` places, zero-allocation, ~10–20 ns/call
#[inline(always)]
fn push_fixed(out: &mut String, v: f64, dp: usize) {
    let neg = v < 0.0;
    let av  = if neg { -v } else { v };
    let scale: u64 = match dp {
        0 => 1, 1 => 10, 2 => 100, 3 => 1_000, 4 => 10_000,
        _ => 10u64.pow(dp as u32),
    };
    let rounded  = (av * scale as f64 + 0.5) as u64;
    let int_part = rounded / scale;
    let dec_part = rounded % scale;
    if neg && (int_part > 0 || dec_part > 0) { out.push('-'); }
    let mut buf = itoa::Buffer::new();
    out.push_str(buf.format(int_part));
    if dp > 0 {
        out.push('.');
        let s = buf.format(dec_part);
        for _ in 0..dp.saturating_sub(s.len()) { out.push('0'); }  // zero-pad
        out.push_str(s);
    }
}
```

**How it works:**
1. Multiply by 10^dp and round → integer with the decimal "baked in"
2. Integer division to split integer part and decimal digits
3. Format both halves with `itoa::Buffer` (zero-allocation integer formatter, 5–10× faster than `write!("{}", i)`)
4. Insert decimal point and zero-pad manually

**Speedup:** ~15× per call (300 ns → 10–20 ns). At 7.4M calls: saves ~850 ms on large models.

### `itoa` crate

`itoa` provides stack-allocated, zero-copy integer-to-string formatting. It writes directly to a fixed-size stack buffer rather than allocating a `String`. Used here for both integer parts of the decimal output and for integer fields (stope IDs, coordinates).

```toml
# rust_core/Cargo.toml
[dependencies]
pyo3    = { version = "0.22", features = ["extension-module"] }
numpy   = "0.22"
ndarray = "0.16"
rayon   = "1"
itoa    = "1"
```

---

## 6. Python Fallback Path

A pure Python/NumPy implementation (`extract_stopes`) is retained alongside the Rust path (`extract_stopes_fast`). The fallback uses `concurrent.futures.ThreadPoolExecutor` for parallelism:

- NumPy releases the GIL during C-level array operations, enabling real multi-core parallelism
- A shared pool (`_POOL = ThreadPoolExecutor(max_workers=cpu_count)`) is created at module import, avoiding per-request spawn overhead
- Per-strip DP runs as independent thread-pool tasks; results are sorted by `(zi, yi, xi)` key to restore deterministic output order

The Python path is ~7–10× slower than the Rust path on large models but requires no compilation step.

---

## 7. Benchmark Results

Measured on a 20-core Windows machine:

| Optimization stage | Dataset | Grid | Time | Speedup vs baseline |
|---|---|---|---|---|
| Baseline (serial Python) | Large | 300×60×200 | ~18 s | 1× |
| Python ThreadPoolExecutor | Large | 300×60×200 | ~7.5 s | 2.4× |
| Rust `dp_all_strips_rs` + Python postprocess | Large | 300×60×200 | ~2.0 s | 9× |
| Rust `optimize_all_rs` (fused, no `itoa`) | Large | 300×60×200 | ~1.2 s | 15× |
| **Rust `optimize_all_rs` + `push_fixed`/`itoa`** | **Large** | **300×60×200** | **~1.0 s** | **18×** |
| **Rust `optimize_all_rs` + `push_fixed`/`itoa`** | **XL** | **400×90×250** | **~2.1 s** | **17.2×** |

The XL model (9M blocks, ~370,000 stopes) demonstrates that the speedup scales well beyond the hackathon dataset.

### Per-stage timing breakdown (XL model)

| Stage | Time |
|---|---|
| CSV parse + 3D grid build (Polars) | ~1.2 s |
| `precompute_rs` (sliding sums) | ~0.4 s |
| `find_best_z_start_rs` | ~0.05 s |
| `optimize_all_rs` (DP + metrics + JSON) | ~1.5 s |
| **Total** | **~3.2 s** |

---

## 8. XL Dataset Generator (`data/gen_xlarge.py`)

### Scale

| Property | Value |
|---|---|
| Grid | 400 × 90 × 250 = **9,000,000 blocks** |
| Cell size | 5 m cube |
| File size | ~444 MB |
| Generation time | ~30 s |
| Stopes at cutoff 1 g/t | ~370,000 |

### Ore body model

Three steeply-dipping high-grade ore shoots modelled with Gaussian grade envelopes in Y and Z, plunging at 75° along X:

```python
shoots = [
    # (yc, zc_base, zc_slope, sigma_y, sigma_z, peak_grade)
    (0.25, 0.30, 0.60, 0.06, 0.12, 22.0),   # shoot A
    (0.55, 0.50, 0.50, 0.07, 0.14, 18.0),   # shoot B
    (0.80, 0.70, 0.45, 0.05, 0.10, 25.0),   # shoot C
]
# plunge: zc = zc_base + zc_slope × (1 - xn)  (deepens toward +X)
```

A log-normal background field (0.5–4 g/t) fills waste zones. Density is correlated with grade (2.66–2.82 t/m³).

### Generation strategy

Naive nested Python loops over 9M rows would take hours. The generator processes one X-slice (NY × NZ = 22,500 rows) at a time using vectorised NumPy, then serialises with `numpy.savetxt` writing to `io.BytesIO` (C-level formatting):

```python
for ix in range(NX):
    grade_2d[:] = sum_of_shoot_gaussians(ix)   # (NY, NZ) array, vectorised
    grade_2d += background_lognormal            # clip to [0.5, 25.0]
    # ... compute density_2d

    buf = np.column_stack([ijk, xc, yc, zc, inc, inc, inc, grade, density])
    sio = io.BytesIO()
    np.savetxt(sio, buf, fmt=[...], delimiter=",")
    f.write(sio.getvalue().decode("ascii"))
```

Peak RAM stays below 500 MB regardless of NX because only one 2D slice is live at a time.

---

## 9. Ore Body Viewer — Block Subsampling

The 3D ore body overlay (`/api/blocks`) returns block centroids as a point cloud. For large models, returning all blocks would overwhelm the browser (9M points ≈ 1 GB JSON).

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
    "count":    total,      # true total (shown in UI)
    "rendered": len(xi),    # actual points sent
    ...
}
```

The fixed seed (`42`) ensures the same subsample is returned on every request for the same model, preventing flickering when the user re-opens the ore body view. The UI shows `"200,000 / 6,500,000 blocks (sampled)"` when subsampling is active.

---

## 10. Server-Side Dataset Loading

Large files (444 MB XL model) are impractical to upload via the browser. The backend exposes two additional endpoints:

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/available-models` | GET | List CSV files in the `data/` directory with sizes |
| `/api/preload` | POST `{"filename": "..."}` | Load a named CSV from the server filesystem |

The frontend `UploadPanel` fetches `/api/available-models` on mount and renders one-click load buttons for each available dataset. Clicking a button POSTs to `/api/preload`, which loads the model into the same server state as a browser upload — the rest of the UI is unchanged.

```python
# backend/main.py
@app.get("/api/available-models")
def available_models():
    data_dir = os.path.join(os.path.dirname(__file__), "..", "data")
    files = []
    for name in sorted(os.listdir(data_dir)):
        if name.lower().endswith(".csv") and not name.startswith("gen_"):
            path = os.path.join(data_dir, name)
            files.append({"filename": name, "size_mb": round(os.path.getsize(path) / 1e6, 1)})
    return {"models": files}
```
