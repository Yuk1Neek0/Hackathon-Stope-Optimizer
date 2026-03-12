"""
optimizer.py — 3D sliding window stope optimizer.

Fixed stope dimensions (Part 1 — DO NOT CHANGE):
  Length    20m → 4 blocks  (X / Easting  direction)
  Thickness  5m → 1 block   (Y / Northing direction)
  Height    30m → 6 blocks  (Z / Elevation — VERTICAL)

MANDATORY constraint (from judging rules):
  All stopes on the same mining level MUST share the same bottom Z elevation.
  Staggered Z offsets are penalised.

  Implementation:
    - Discrete Z levels: z_start, z_start+6, z_start+12, ...
    - "Teams may choose any starting elevation" → we try all 6 possible
      starting offsets (0–5 blocks) and keep the one that maximises gold.

Selection algorithm: exact 1D DP per (level, Y-strip)
  Since STOPE_T = 1 block in Y, stopes at different Y positions never
  overlap.  Each Y-strip is therefore independent, and the optimal
  non-overlapping selection along X is solvable exactly with DP in O(nx).
  This is OPTIMAL (not just greedy) and still runs in milliseconds.

WAG formula (from Technical Notes):
  WAG = Σ(tonnes_i × grade_i) / Σ(tonnes_i)
      = Σ(density_i × grade_i) / Σ(density_i)   [vol_per_block cancels]
"""

import numpy as np
from concurrent.futures import ThreadPoolExecutor, as_completed
from parser import CELL_SIZE, VOL_PER_BLOCK

# Thread pool shared across all requests (avoids spawn overhead per call).
# Workers = CPU count; numpy releases the GIL during array ops so all threads
# run truly in parallel for the compute-bound sections.
import os
_POOL = ThreadPoolExecutor(max_workers=os.cpu_count() or 4)

# Fixed stope geometry — CORRECTED axis mapping
STOPE_LENGTH_M    = 20   # X direction (Easting)
STOPE_THICKNESS_M =  5   # Y direction (Northing) — narrow dimension
STOPE_HEIGHT_M    = 30   # Z direction (Elevation) — HEIGHT IS VERTICAL

STOPE_L = STOPE_LENGTH_M    // CELL_SIZE   # 4 blocks in X
STOPE_T = STOPE_THICKNESS_M // CELL_SIZE   # 1 block  in Y
STOPE_H = STOPE_HEIGHT_M    // CELL_SIZE   # 6 blocks in Z

STOPE_VOLUME = STOPE_LENGTH_M * STOPE_THICKNESS_M * STOPE_HEIGHT_M  # 3000 m³


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _sliding_sum(arr: np.ndarray, wx: int, wy: int, wz: int) -> np.ndarray:
    """
    Compute sliding window sum with window (wx, wy, wz) using prefix sums.
    Returns shape (nx-wx+1, ny-wy+1, nz-wz+1).  O(n) complexity.
    """
    cs = np.cumsum(arr, axis=0)
    cs = np.concatenate([np.zeros((1, arr.shape[1], arr.shape[2]), dtype=arr.dtype), cs], axis=0)
    s  = cs[wx:] - cs[:-wx]
    cs = np.cumsum(s, axis=1)
    cs = np.concatenate([np.zeros((s.shape[0], 1, s.shape[2]), dtype=arr.dtype), cs], axis=1)
    s  = cs[:, wy:] - cs[:, :-wy]
    cs = np.cumsum(s, axis=2)
    cs = np.concatenate([np.zeros((s.shape[0], s.shape[1], 1), dtype=arr.dtype), cs], axis=2)
    s  = cs[:, :, wz:] - cs[:, :, :-wz]
    return s


def _dp_1d(wag_row: np.ndarray, gold_row: np.ndarray,
           cutoff: float, L: int, pillar: int = 1) -> list[int]:
    """
    Optimal 1D selection of non-overlapping windows of fixed length L
    with minimum pillar width between adjacent stopes.

    Gap between any two selected positions must be >= L + pillar blocks.
    Default pillar = 1 block (5 m minimum pillar width).

    DP recurrence (step = L + pillar):
      dp[i] = max gold achievable from positions 0..i-1
      dp[i] = max(dp[i-1],                                   # skip i-1
                  dp[max(0, i-(L+pillar))] + gold[i-1])      # take i-1
      (take only when wag[i-1] >= cutoff)

    Returns sorted list of selected xi indices.
    """
    step = L + pillar
    n = len(wag_row)
    dp = np.zeros(n + 1, dtype=np.float64)

    for i in range(1, n + 1):
        xi = i - 1
        skip_val = dp[i - 1]
        take_val = 0.0
        if wag_row[xi] >= cutoff:
            prev = max(0, i - step)
            take_val = dp[prev] + gold_row[xi]
        dp[i] = skip_val if skip_val >= take_val else take_val

    # Backtrack to recover selected positions
    selected = []
    i = n
    while i > 0:
        xi = i - 1
        if (wag_row[xi] >= cutoff and
                dp[i] == dp[max(0, i - step)] + gold_row[xi]):
            selected.append(xi)
            i = max(0, i - step)
        else:
            i -= 1

    return selected[::-1]


def _total_gold_for_start(gold_grid: np.ndarray, wag_grid: np.ndarray,
                           cutoff: float, z_start: int) -> float:
    """Quick estimate: sum of all gold at level Z positions for this start offset."""
    nz_w = wag_grid.shape[2]
    total = 0.0
    for zi in range(z_start, nz_w, STOPE_H):
        mask  = wag_grid[:, :, zi] >= cutoff
        total += gold_grid[:, :, zi][mask].sum()
    return total


def find_best_z_start(gold_grid: np.ndarray, wag_grid: np.ndarray,
                       cutoff: float) -> int:
    """
    Try all STOPE_H (6) possible starting Z offsets in parallel.
    Return the one that maximises total gold captured at this cutoff.
    Teams may choose any starting elevation — we pick the best.
    """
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
    return best_start


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def precompute(grade_grid: np.ndarray, density_grid: np.ndarray):
    """
    Called ONCE at startup.  Pre-computes stope-level metrics at every
    valid window position.

    Uses float32 (half the memory of float64 — ~33 MB vs ~65 MB for this
    dataset).  Precision loss is < 0.001 g/t, negligible for mining decisions.

    Window: (STOPE_L, STOPE_T, STOPE_H) = (4 blocks X, 1 block Y, 6 blocks Z)
    Returns: (wag_grid, tonnes_grid, gold_grid, waste_grid, avg_density_grid)
      Shape: (nx-L+1, ny-T+1, nz-H+1) = (103, 170, 89)
    """
    gd      = (grade_grid * density_grid).astype(np.float32)
    d       =  density_grid              .astype(np.float32)
    waste_d = np.where(grade_grid <= 0, density_grid, 0.0).astype(np.float32)

    # Parallelise the three independent sliding-sum calls.
    # NumPy releases the GIL during cumsum, so threads run truly in parallel.
    futures = {
        _POOL.submit(_sliding_sum, gd,      STOPE_L, STOPE_T, STOPE_H): "gd",
        _POOL.submit(_sliding_sum, d,       STOPE_L, STOPE_T, STOPE_H): "d",
        _POOL.submit(_sliding_sum, waste_d, STOPE_L, STOPE_T, STOPE_H): "wd",
    }
    results = {}
    for fut in as_completed(futures):
        results[futures[fut]] = fut.result()
    sum_gd, sum_d, sum_wd = results["gd"], results["d"], results["wd"]

    n_blocks = STOPE_L * STOPE_T * STOPE_H   # 24 blocks per stope
    wag_grid         = np.where(sum_d > 0, sum_gd / sum_d, 0.0).astype(np.float32)
    tonnes_grid      = (sum_d  * VOL_PER_BLOCK).astype(np.float32)
    gold_grid        = (sum_gd * VOL_PER_BLOCK).astype(np.float32)
    avg_density_grid = (sum_d  / n_blocks)     .astype(np.float32)
    waste_grid       = (sum_wd * VOL_PER_BLOCK).astype(np.float32)

    return wag_grid, tonnes_grid, gold_grid, waste_grid, avg_density_grid


def _compute_nsv(gold_oz: float, total_tonnes: float, econ: dict) -> float:
    """
    NSV (Net Smelter Value) per stope in USD, adjusted for dilution and mining recovery.

    Dilution:        waste rock mixed with ore reduces effective gold grade
                     effective_gold_oz = gold_oz × (1 - dilution) / (1 + dilution × density_ratio)
                     Simplified: effective_gold_oz = gold_oz × (1 - dilution_factor)
    Mining recovery: fraction of ore tonnes actually extracted
                     mined_tonnes = total_tonnes × mining_recovery

    NSV = Revenue - Mining cost - Processing cost - Refining cost - Royalty - G&A - Sustaining CapEx
    """
    recovery        = econ["metallurgical_recovery"]
    gold_price      = econ["gold_price_usd"]
    dilution        = econ.get("dilution_factor",         0.15)
    mine_rec        = econ.get("mining_recovery",         0.90)
    payable_pct     = econ.get("payable_pct",            0.995)
    ga_cost         = econ.get("ga_cost_per_t",           5.0)
    sustaining      = econ.get("sustaining_capex_per_t",  5.0)

    effective_gold_oz = gold_oz * (1.0 - dilution) * mine_rec
    mined_tonnes      = total_tonnes * mine_rec

    recovered_oz  = effective_gold_oz * recovery
    payable_oz    = recovered_oz * payable_pct
    gross_revenue = payable_oz * gold_price
    royalty       = gross_revenue * econ["royalty_pct"]
    revenue_net   = gross_revenue - royalty
    mining_cost   = mined_tonnes * econ["mining_cost_per_t"]
    proc_cost     = mined_tonnes * econ["processing_cost_per_t"]
    refining_cost = payable_oz   * econ["refining_cost_per_oz"]
    ga_total      = mined_tonnes * ga_cost
    sustaining_total = mined_tonnes * sustaining
    return revenue_net - mining_cost - proc_cost - refining_cost - ga_total - sustaining_total


def extract_stopes(
    wag_grid:         np.ndarray,
    tonnes_grid:      np.ndarray,
    gold_grid:        np.ndarray,
    waste_grid:       np.ndarray,
    avg_density_grid: np.ndarray,
    x_coords:         np.ndarray,
    y_coords:         np.ndarray,
    z_coords:         np.ndarray,
    cutoff_grade:     float,
    z_start:          int | None = None,
    pillar_blocks:    int = 1,
    economics:        dict | None = None,
) -> tuple[list[dict], int]:
    """
    Extract optimal non-overlapping stopes aligned to discrete Z levels.

    - z_start: starting Z index offset (0–5).  If None, auto-selects the
      offset that maximises gold at this cutoff (Part 2 support).
    - pillar_blocks: minimum gap (in blocks) between adjacent stopes in X.
      Default = 1 block = 5 m pillar width (spec requirement).
    - Uses exact 1D DP per Y-strip per level → globally optimal per strip.
    - All stopes on the same level share the same bottom Z elevation. ✓

    Returns: (stopes list, z_start used)
    """
    if economics is None:
        economics = {}
    econ = {
        "gold_price_usd":         economics.get("gold_price_usd",        5200.0),
        "mining_cost_per_t":      economics.get("mining_cost_per_t",       50.0),
        "processing_cost_per_t":  economics.get("processing_cost_per_t",   18.0),
        "refining_cost_per_oz":   economics.get("refining_cost_per_oz",    20.0),
        "metallurgical_recovery": economics.get("metallurgical_recovery",   0.92),
        "royalty_pct":            economics.get("royalty_pct",              0.03),
        "dilution_factor":        economics.get("dilution_factor",          0.15),
        "mining_recovery":        economics.get("mining_recovery",          0.90),
        "payable_pct":            economics.get("payable_pct",             0.995),
        "ga_cost_per_t":          economics.get("ga_cost_per_t",            5.0),
        "sustaining_capex_per_t": economics.get("sustaining_capex_per_t",   5.0),
        "use_nsv_filter":         economics.get("use_nsv_filter",          False),
        "nsv_min_usd":            economics.get("nsv_min_usd",             0.0),
        "nsv_max_usd":            economics.get("nsv_max_usd",             0.0),
    }
    use_nsv  = econ["use_nsv_filter"]
    nsv_min  = econ["nsv_min_usd"]
    nsv_max  = econ["nsv_max_usd"]

    if z_start is None:
        z_start = find_best_z_start(gold_grid, wag_grid, cutoff_grade)

    nz_w = wag_grid.shape[2]
    half = CELL_SIZE / 2.0

    # ── Worker: process one (zi, yi) strip and return a list of stope dicts ──
    def _process_strip(zi: int, yi: int) -> list[dict]:
        wag_row  = wag_grid [:, yi, zi]
        gold_row = gold_grid[:, yi, zi]
        selected = _dp_1d(wag_row, gold_row, cutoff_grade, STOPE_L, pillar=pillar_blocks)
        results  = []

        dilution = econ["dilution_factor"]
        mine_rec = econ["mining_recovery"]
        met_rec  = econ["metallurgical_recovery"]
        payable  = econ["payable_pct"]

        z_min = float(z_coords[zi]               - half)
        z_max = float(z_coords[zi + STOPE_H - 1] + half)
        y_min = float(y_coords[yi]               - half)
        y_max = float(y_coords[yi + STOPE_T - 1] + half)

        for xi in selected:
            tonnes     = float(tonnes_grid     [xi, yi, zi])
            gold_grams = float(gold_grid       [xi, yi, zi])
            waste_t    = float(waste_grid      [xi, yi, zi])
            avg_den    = float(avg_density_grid[xi, yi, zi])
            gold_oz    = gold_grams / 31.1035
            nsv        = _compute_nsv(gold_oz, tonnes, econ)

            if use_nsv:
                if nsv < nsv_min:
                    continue
                if nsv_max > 0 and nsv > nsv_max:
                    continue

            x_min = float(x_coords[xi]               - half)
            x_max = float(x_coords[xi + STOPE_L - 1] + half)

            ore_tonnes   = tonnes - waste_t
            dilution_pct = (waste_t / tonnes * 100.0) if tonnes > 0 else 0.0
            recovered_oz = gold_oz * (1.0 - dilution) * mine_rec * met_rec * payable
            nsr_per_t    = nsv / tonnes if tonnes > 0 else 0.0

            mined_t      = tonnes * mine_rec
            payable_oz_v = gold_oz * (1.0 - dilution) * mine_rec * met_rec * payable
            gross_rev    = payable_oz_v * econ["gold_price_usd"]
            royalty_v    = gross_rev    * econ["royalty_pct"]
            mining_v     = mined_t      * econ["mining_cost_per_t"]
            proc_v       = mined_t      * econ["processing_cost_per_t"]
            refining_v   = payable_oz_v * econ["refining_cost_per_oz"]
            ga_v         = mined_t      * econ["ga_cost_per_t"]
            sust_v       = mined_t      * econ["sustaining_capex_per_t"]

            results.append({
                "stope_id":      None,   # assigned after merge (preserves order)
                "easting":       round((x_min + x_max) / 2, 1),
                "northing":      round((y_min + y_max) / 2, 1),
                "rl":            round((z_min + z_max) / 2, 1),
                "level_name":    f"{z_min:.0f} RL",
                "x_min": x_min, "x_max": x_max,
                "y_min": y_min, "y_max": y_max,
                "z_min": z_min, "z_max": z_max,
                "strike_length": float(STOPE_LENGTH_M),
                "stope_height":  float(STOPE_HEIGHT_M),
                "stope_width":   float(STOPE_THICKNESS_M),
                "volume":        float(STOPE_VOLUME),
                "tonnes":        round(tonnes,       2),
                "ore_tonnes":    round(ore_tonnes,   2),
                "waste_tonnes":  round(waste_t,      2),
                "dilution_pct":  round(dilution_pct, 2),
                "avg_density":   round(avg_den,      4),
                "head_grade":    round(float(wag_grid[xi, yi, zi]), 4),
                "gold_grams":    round(gold_grams,   2),
                "contained_oz":  round(gold_oz,      2),
                "recovered_oz":  round(recovered_oz, 2),
                "nsr_per_t":     round(nsr_per_t,    2),
                "nsv_usd":       round(nsv,          0),
                "gross_revenue_usd":   round(gross_rev,  0),
                "royalty_usd":         round(royalty_v,  0),
                "mining_cost_usd":     round(mining_v,   0),
                "processing_cost_usd": round(proc_v,     0),
                "refining_cost_usd":   round(refining_v, 0),
                "ga_cost_usd":         round(ga_v,       0),
                "sustaining_cost_usd": round(sust_v,     0),
                "avg_grade":     round(float(wag_grid[xi, yi, zi]), 4),
                "gold_oz":       round(gold_oz,      2),
                "cutoff_used":   float(cutoff_grade),
                "level_z":       round(z_min, 1),
                # sort key to restore deterministic level→strip order after parallel merge
                "_sort_key":     (zi, yi, xi),
            })
        return results

    # ── Submit all (level × Y-strip) jobs in parallel ──
    level_zis = list(range(z_start, nz_w, STOPE_H))
    ny_w      = wag_grid.shape[1]

    futures_list = [
        _POOL.submit(_process_strip, zi, yi)
        for zi in level_zis
        for yi in range(ny_w)
    ]

    # Collect and flatten results; sort by (zi, yi, xi) to keep deterministic order
    all_stopes = []
    for fut in futures_list:
        all_stopes.extend(fut.result())

    all_stopes.sort(key=lambda s: s["_sort_key"])

    # Assign sequential stope IDs and remove the internal sort key
    stopes = []
    for k, s in enumerate(all_stopes, start=1):
        s["stope_id"] = f"Stope_{k:04d}"
        del s["_sort_key"]
        stopes.append(s)

    return stopes, z_start
