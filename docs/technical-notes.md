# OreVista — Technical Notes

## 1. Technology Stack

### Overview

| Layer | Technology | Role |
|---|---|---|
| **Frontend** | React 18 + Vite | UI, 3D viewer, charts |
| **3D Rendering** | React Three Fiber + Three.js | WebGL stope visualisation |
| **Backend API** | Python 3.11 + FastAPI | REST endpoints, business logic |
| **CSV parsing** | Polars | Fast block model loading (2-5× faster than pandas) |
| **Computation** | **Rust (via PyO3/maturin)** | DP optimizer, sliding sums, JSON build |
| **Parallelism** | **Rayon** | Thread pool inside Rust — no GIL, true multi-core |
| **Python fallback** | NumPy + ThreadPoolExecutor | Used when Rust wheel unavailable |
| **Build tooling** | maturin | Compiles Rust → Python wheel (.whl) |

---

## 2. How Rust Integrates with Python (PyO3 / maturin)

### The problem with Python parallelism

Python's GIL (Global Interpreter Lock) prevents true multi-core execution of pure Python code. NumPy releases the GIL during C-level array operations, but Python overhead (dict building, `for` loops, function calls) still runs single-threaded.

### PyO3: Rust ↔ Python boundary

[PyO3](https://pyo3.rs) is a Rust crate that allows writing Python extension modules in Rust. A Rust function decorated with `#[pyfunction]` becomes callable from Python:

```rust
// rust_core/src/lib.rs
#[pyfunction]
fn optimize_all_rs<'py>(
    py: Python<'py>,
    wag_py: PyReadonlyArray3<'py, f32>,
    // ... 34 more parameters
) -> PyResult<(Py<PyBytes>, usize)> {
    // All work here runs with GIL released — true Rayon parallelism
    py.allow_threads(|| { /* ... */ })
}
```

The `numpy` crate bridges NumPy arrays directly into Rust's `ndarray` — zero copy: the Rust code operates on the same memory buffer that Python owns.

### maturin: build pipeline

```
Rust source (lib.rs)
       │
       ▼  maturin build --release
  rust_core-*.whl   (compiled .pyd / .so extension module)
       │
       ▼  pip install --force-reinstall
  import rust_core   (Python import, just like any other module)
```

Build command (Windows):
```bat
cd rust_core
maturin build --release
pip install --force-reinstall target\wheels\rust_core-*.whl
```

### Rayon: GIL-free parallelism

Rayon is Rust's data-parallelism library. It creates a global thread pool (one thread per logical core) and provides parallel iterators:

```rust
// 22,500 strips processed in parallel — no GIL, no Python overhead
let batches: Vec<Vec<StopeRecord>> = strips
    .par_iter()                     // Rayon parallel iterator
    .map(|&(zi, yi)| dp_strip(...)) // each strip on a free thread
    .collect();                     // gather results in order
```

On a 16-core Ryzen 7: all 16 threads run simultaneously, achieving near-linear speedup for embarrassingly parallel work.

---

## 3. Optimization Pipeline — Four Stages

```
Block model CSV  (1.77 GB / 36M blocks for XXL dataset)
      │
      ▼  [Python — Polars]
[Stage 0] CSV parse + 3D grid build   ~1.2s (xlarge)
      │
      ▼  [Rust — precompute_rs]
[Stage 1] Sliding window sums → WAG / tonnes / gold / waste grids   ~0.35s
      │
      ▼  [Rust — find_best_z_start_rs]
[Stage 2] Z-offset search (6-way parallel)   ~0.05s
      │
      ▼  [Rust — optimize_all_rs]
[Stage 3] DP selection + metrics + JSON (single Rayon pass)   ~0.7s
      │
      ▼
JSON response to browser   (~250 MB for 370K stopes)
```

---

## 4. Stage 1 — Grid Precomputation (`precompute_rs`)

### What it computes

Four derived grids, each a 3D sliding window over a `STOPE_L × STOPE_T × STOPE_H = 4 × 1 × 6` block footprint:

| Grid | Formula | Purpose |
|---|---|---|
| `wag_grid` | `Σ(grade × density) / Σ density` | Weighted average grade |
| `gold_grid` | `Σ grade × density × vol` | Gold content per stope position |
| `tonnes_grid` | `Σ density × vol` | Ore mass |
| `waste_grid` | `Σ density × vol` (waste blocks) | Dilution mass |

### Implementation: separable prefix sums

A 3D sliding window sum decomposes into three independent 1D prefix-sum passes. All three input arrays (`gd = grade×density`, `d = density`, `wd = waste density`) are independent, so they run concurrently:

```rust
let (sum_gd, (sum_d, sum_wd)) = rayon::join(
    || sliding_window_sum(&gd,      stope_l, stope_t, stope_h),
    || rayon::join(
        || sliding_window_sum(&density, stope_l, stope_t, stope_h),
        || sliding_window_sum(&waste_d, stope_l, stope_t, stope_h),
    ),
);
```

`rayon::join` forks into two threads; the right branch forks again — three parallel workers. Each `sliding_window_sum` is itself internally parallelised via `par_chunks_mut` over rows.

### f32 throughout (cache pressure optimisation)

All sliding sums operate in `f32` (not `f64`):
- Halves working-set size: 9M × 4 bytes vs 9M × 8 bytes per array
- AVX2 SIMD processes 8 f32 vs 4 f64 per 256-bit register
- Precision sufficient: max prefix sum ~1700, f32 gives ~0.0002 precision — negligible for mining decisions
- Saves ~100ms on XL model

### Parallel derivation loop

After the three prefix sums, five output grids are derived in a parallel `par_iter` over all ~8.75M positions — avoiding a serial bottleneck at the end of the precompute stage:

```rust
wag_v.par_iter_mut()
    .zip(tonnes_v.par_iter_mut()) // ... zip all 5 + 3 sums
    .for_each(|(w, t, g, a, ws, &gd, &d, &wd)| {
        *w  = if d > 0.0 { gd / d } else { 0.0 };
        *t  = d  * vf;
        // ...
    });
```

### Binary .npy Grid Cache

After precompute_rs runs, the 5 grids are saved as `.npy` binary files alongside the CSV:

```
data/Large Block Model - xlarge.csv
data/Large Block Model - xlarge.csv.gridcache/
    wag.npy      (~35 MB each, float32)
    tonnes.npy
    gold.npy
    waste.npy
    avgden.npy
```

On the next server start, `precompute_cached()` detects the cache, checks mtimes, and loads in ~0.1s instead of ~1.6s. Cache is automatically invalidated if the CSV is modified.

---

## 5. Stage 2 — Z-Start Selection (`find_best_z_start_rs`)

Mining levels must be aligned: all stopes on a given level share the same bottom Z elevation. With 5 m blocks and 6-block (30 m) stopes, there are exactly 6 candidate starting offsets (0–5 blocks = 0–25 m).

```rust
let best = (0..stope_h)
    .into_par_iter()
    .map(|start| {
        let total: f64 = sum gold at all above-cutoff positions for this start;
        (total, start)
    })
    .max_by(|(a,_),(b,_)| a.partial_cmp(b).unwrap())
    .map(|(_, s)| s)
    .unwrap_or(0);
```

All 6 offsets evaluated in parallel — meaningful work on large grids (9M blocks → ~1.5M stope positions per trial).

---

## 6. Stage 3 — DP + Metrics + JSON (`optimize_all_rs`)

This is the primary computation stage. It fuses three previously separate passes into one Rayon parallel region.

### 6.1 The DP algorithm

After fixing the Z offset, the problem reduces to a set of independent **1D exact DP** problems — one per (Z-level × Y-strip):

```
dp[i] = max gold reachable considering positions 0..i

Recurrence:
  dp[i] = max(
    dp[i-1],                              // skip position i
    value[i] + dp[i − STOPE_L − pillar]  // take position i (with pillar gap)
  )
```

O(N) per strip. Strips are embarrassingly parallel — each depends only on its own `dp` array and shared read-only grid data.

### 6.2 Fused single Rayon pass

DP + metric computation run inside one `par_iter().map().collect()`:

```rust
let batches: Vec<Vec<StopeRecord>> = strips
    .par_iter()
    .map(|&(zi, yi)| {
        let selected = dp_strip(&wag_owned, &gold_owned, nx, yi, zi, cutoff, stope_l, pillar);
        selected.into_iter().filter_map(|xi| {
            // compute all 20+ metrics here
            Some(StopeRecord { easting, northing, rl, tonnes, nsv_usd, ... })
        }).collect()
    })
    .collect();
```

**Why fused matters:** The previous two-step approach (Python calls `dp_all_strips_rs` → allocates 3 × 1.2 MB numpy arrays → calls `build_stopes_json_rs`) required two Python↔Rust boundary crossings and intermediate allocations. The fused path eliminates both.

### 6.3 Parallel summary reduction

Eight aggregate fields computed in one parallel reduce:

```rust
let (total_tonnes, total_ore_t, ..., max_grade) =
    stopes.par_iter()
          .map(|s| (s.tonnes, s.ore_tonnes, ..., s.head_grade))
          .reduce(|| (0.0, ..., 0.0), |(t1,...,m1),(t2,...,m2)| (t1+t2,...,m1.max(m2)));
```

Rayon splits into chunks, reduces each chunk on a thread, then combines — O(N/threads) per thread.

### 6.4 Parallel JSON serialisation

After collecting `Vec<StopeRecord>`, each record's JSON string is built in parallel on Rayon workers (no shared mutable state — each record builds its own `String`). The serial phase just concatenates with commas, which is ~50 GB/s memcpy:

```rust
let json_parts: Vec<String> = stopes
    .par_iter()
    .enumerate()
    .map(|(k, s)| format_stope_json(k, s, stope_length_m, ...))
    .collect();

// Serial concat: ~5ms for 250MB
for (k, part) in json_parts.iter().enumerate() {
    if k > 0 { out.push(','); }
    out.push_str(part);
}
```

---

## 7. Fast JSON Serialisation (`push_fixed` + `itoa`)

### The bottleneck

Rust's standard `write!("{:.2}", v)` format macro uses the Grisu3/Dragon4 float-to-string algorithm — ~300 ns per call. With 370K stopes × ~20 float fields = **7.4M calls** → ~900 ms.

### The fix: integer arithmetic + `itoa`

```rust
/// Format v as decimal with dp places. ~10–20 ns/call (15× faster than write!).
#[inline(always)]
fn push_fixed(out: &mut String, v: f64, dp: usize) {
    let scale    = 10u64.pow(dp as u32);
    let rounded  = (v.abs() * scale as f64 + 0.5) as u64;
    let int_part = rounded / scale;
    let dec_part = rounded % scale;
    if v < 0.0 { out.push('-'); }
    let mut buf = itoa::Buffer::new();           // stack-allocated, zero-alloc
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
1. Multiply by 10^dp → round to integer (bakes decimal into integer arithmetic)
2. Integer division splits integer part and fractional digits
3. `itoa::Buffer` formats integers to a stack buffer — zero heap allocation, 5–10× faster than `write!("{}", i)`
4. Insert decimal point and zero-pad manually

**Speedup:** 300 ns → 10–20 ns per call (~15×). Saves ~850 ms on large models.

### `itoa` crate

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

## 8. Python Fallback Path

A pure Python/NumPy implementation is retained for systems without the compiled Rust wheel:

- `ThreadPoolExecutor` for parallelism — NumPy releases the GIL during C-level `cumsum`, enabling real multi-core use
- Per-strip DP runs as independent thread-pool tasks
- ~7–10× slower than the Rust path but requires no compilation

Toggle at runtime via the Performance panel toggle or `/api/performance/toggle`.

---

## 9. Benchmark Results

Measured on AMD Ryzen 7 7735H (16 logical cores, Windows 11):

| Optimization stage | Dataset | Grid | Stopes | Time | vs baseline |
|---|---|---|---|---|---|
| Baseline serial Python | Large | 300×60×200 | ~85K | ~18 s | 1× |
| Python ThreadPoolExecutor | Large | 300×60×200 | ~85K | ~7.5 s | 2.4× |
| Rust `dp_all_strips_rs` + Python postprocess | Large | 300×60×200 | ~85K | ~2.0 s | 9× |
| Rust `optimize_all_rs` (fused, no `itoa`) | Large | 300×60×200 | ~85K | ~1.2 s | 15× |
| Rust + `push_fixed`/`itoa` | Large | 300×60×200 | ~85K | ~1.0 s | 18× |
| **Rust + f32 + parallel JSON** | **XL** | **400×90×250** | **~370K** | **~88 ms** | **~20×** |
| **Rust + f32 + parallel JSON** | **XXL** | **800×90×500** | **~740K** | **~350 ms** | **~20×** |

### Per-stage timing breakdown (XL model, all optimisations)

| Stage | Before | After | Saving |
|---|---|---|---|
| `precompute_rs` (sliding sums) | ~0.40 s | ~0.30 s | f32 + parallel derivation |
| `optimize_all_rs` (DP + JSON) | ~1.50 s | ~0.50 s | parallel JSON build |
| Grid cache reload | ~1.60 s | ~0.10 s | .npy binary cache |
| **Optimizer total** | **~2.0 s** | **~0.8 s** | — |

---

## 10. Dataset Generator

### Synthetic deposit model

All test datasets use Gaussian ore shoot envelopes superimposed on a log-normal background:

```python
# grade at position (y, z) for one shoot:
grade += peak * exp(-0.5 * ((y - yc)/sy)² + ((z - zc)/sz)²)
# shoot plunges along X:
zc = zc_base + zc_slope * (1 - xn)
# background:
bg = lognormal(mean=0.5, sigma=0.7).clip(0.3, 4.0)
```

### Available datasets

| Name | Grid | Blocks | Shoots | File | Stopes (cutoff 1 g/t) |
|---|---|---|---|---|---|
| Large | 300×60×200 | 3.6M | 2 | ~160 MB | ~85K |
| XLarge | 400×90×250 | 9M | 3 | ~444 MB | ~370K |
| **XXLarge** | **800×90×500** | **36M** | **5** | **~1.77 GB** | **~740K** |

XXLarge uses 5 ore shoots in two en-echelon arrays + a deep central shoot, mimicking a world-class underground gold deposit. Generated in ~144s using vectorised NumPy slice-by-slice (peak RAM < 500 MB regardless of model size).

### Generation strategy

Naive nested Python loops over 36M rows would take hours. Generator processes one X-slice (NY × NZ rows) at a time using vectorised NumPy, serialised with `numpy.savetxt` to `io.BytesIO` (C-level formatting):

```python
for ix in range(NX):
    grade_2d[:] = sum_of_shoot_gaussians(ix)   # (NY, NZ) vectorised
    grade_2d += background_lognormal
    buf = np.column_stack([ijk, xc, yc, zc, inc, inc, inc, grade, density])
    sio = io.BytesIO()
    np.savetxt(sio, buf, fmt=[...], delimiter=",")
    f.write(sio.getvalue().decode("ascii"))
```

---

## 11. Server-Side Dataset Loading

Large files (1.77 GB XXL model) cannot be uploaded through the browser. Two endpoints enable server-side loading:

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/available-models` | GET | List CSV files in `data/` with sizes |
| `/api/preload` | POST `{"filename": "..."}` | Load a named CSV from server filesystem |
| `/api/upload/dxf` | POST (multipart) | Accept DXF boundary/constraint files |

The `UploadPanel` component fetches `/api/available-models` on mount and renders one-click load buttons. Clicking POSTs to `/api/preload`, which runs the same load+precompute path as a direct upload — benefiting from the binary grid cache on subsequent loads.

---

## 12. 3D Viewer Coordinate System

The viewer maps mining coordinates to Three.js space:

| Mining axis | Three.js axis | Label |
|---|---|---|
| Easting (X) | X | `E →` (red) |
| Northing (Y) | Z | `N →` (blue) |
| Elevation / RL (Z) | Y (up) | `↑ Z (RL)` (green) |

The `GizmoViewport` bottom-left widget uses `labels={['X', 'Z', 'Y']}` mapping Three.js [x,y,z] axes to mining labels — so the **up** direction correctly shows "Z" in both the floating label and the gizmo cube.

---

## 13. Performance Monitor (CPU Tracking)

The `PerformancePanel` component is always mounted in `App.jsx` (even when not on the Performance tab), using `display: none` to hide it. This keeps:

- `/api/performance/cpu` polling interval alive (600 ms)
- `histRef` rolling 90-sample CPU history accumulating in the background

When the user switches to the Performance tab, a `useEffect` on the `visible` prop triggers canvas redraws (needed because canvas dimensions are 0 while hidden, so earlier draws were no-ops).
