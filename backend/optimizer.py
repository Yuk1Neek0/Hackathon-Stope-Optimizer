"""
optimizer.py — 3D sliding window stope optimizer.

Fixed stope dimensions (Part 1 — DO NOT CHANGE):
  Length    20m → 4 blocks  (X / Easting direction)
  Height    30m → 6 blocks  (Y / Northing direction)
  Thickness  5m → 1 block   (Z / Elevation direction)

Algorithm:
  1. Pre-compute WAG (weighted average grade) at every valid stope position
     using prefix-sum technique — O(n), runs in <1 second at startup.
  2. For a new cutoff grade (Part 2 live challenge): just filter WAG grid —
     takes milliseconds.

WAG formula (from Technical Notes):
  WAG = Σ(tonnes_i × grade_i) / Σ(tonnes_i)
      = Σ(density_i × grade_i) / Σ(density_i)   [vol_per_block cancels]
"""

import numpy as np
from parser import CELL_SIZE, VOL_PER_BLOCK

# Fixed stope geometry
STOPE_LENGTH_M    = 20   # X direction
STOPE_HEIGHT_M    = 30   # Y direction
STOPE_THICKNESS_M = 5    # Z direction

STOPE_L = STOPE_LENGTH_M    // CELL_SIZE  # 4 blocks
STOPE_H = STOPE_HEIGHT_M    // CELL_SIZE  # 6 blocks
STOPE_T = STOPE_THICKNESS_M // CELL_SIZE  # 1 block

STOPE_VOLUME = STOPE_LENGTH_M * STOPE_HEIGHT_M * STOPE_THICKNESS_M  # 3000 m³


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _sliding_sum(arr: np.ndarray, wx: int, wy: int, wz: int) -> np.ndarray:
    """
    Compute sliding window sum of `arr` with window (wx, wy, wz) using
    prefix sums.  Returns array of shape
      (nx-wx+1, ny-wy+1, nz-wz+1).
    Complexity: O(nx·ny·nz) — much faster than nested loops.
    """
    # Axis 0
    cs = np.cumsum(arr, axis=0)
    cs = np.concatenate([np.zeros((1, arr.shape[1], arr.shape[2]), dtype=arr.dtype), cs], axis=0)
    s  = cs[wx:] - cs[:-wx]
    # Axis 1
    cs = np.cumsum(s, axis=1)
    cs = np.concatenate([np.zeros((s.shape[0], 1, s.shape[2]), dtype=arr.dtype), cs], axis=1)
    s  = cs[:, wy:] - cs[:, :-wy]
    # Axis 2
    cs = np.cumsum(s, axis=2)
    cs = np.concatenate([np.zeros((s.shape[0], s.shape[1], 1), dtype=arr.dtype), cs], axis=2)
    s  = cs[:, :, wz:] - cs[:, :, :-wz]
    return s


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def precompute(grade_grid: np.ndarray, density_grid: np.ndarray):
    """
    Called ONCE at startup.  Pre-computes stope-level metrics for every
    valid window position.

    Returns: (wag_grid, tonnes_grid, gold_grid)
      All three have shape (NX-L+1, NY-H+1, NZ-T+1).
    """
    gd = (grade_grid   * density_grid).astype(np.float64)
    d  =  density_grid                 .astype(np.float64)

    sum_gd = _sliding_sum(gd, STOPE_L, STOPE_H, STOPE_T)
    sum_d  = _sliding_sum(d,  STOPE_L, STOPE_H, STOPE_T)

    wag_grid    = np.where(sum_d > 0, sum_gd / sum_d, 0.0)
    tonnes_grid = sum_d  * VOL_PER_BLOCK        # tonnes at each position
    gold_grid   = sum_gd * VOL_PER_BLOCK        # grams Au at each position

    return wag_grid, tonnes_grid, gold_grid


def extract_stopes(
    wag_grid:    np.ndarray,
    tonnes_grid: np.ndarray,
    gold_grid:   np.ndarray,
    x_coords:    np.ndarray,
    y_coords:    np.ndarray,
    z_coords:    np.ndarray,
    cutoff_grade: float,
) -> list[dict]:
    """
    Filter pre-computed grids by cutoff and convert to stope dicts.
    This is the FAST step called during the live Part 2 challenge.
    """
    positions = np.argwhere(wag_grid >= cutoff_grade)

    stopes = []
    half = CELL_SIZE / 2.0

    for k, (xi, yi, zi) in enumerate(positions):
        x_min = float(x_coords[xi]               - half)
        x_max = float(x_coords[xi + STOPE_L - 1] + half)
        y_min = float(y_coords[yi]               - half)
        y_max = float(y_coords[yi + STOPE_H - 1] + half)
        z_min = float(z_coords[zi]               - half)
        z_max = float(z_coords[zi + STOPE_T - 1] + half)

        tonnes     = float(tonnes_grid[xi, yi, zi])
        gold_grams = float(gold_grid  [xi, yi, zi])

        stopes.append({
            "stope_id":    f"Stope_{k + 1:04d}",
            "x_min": x_min, "x_max": x_max,
            "y_min": y_min, "y_max": y_max,
            "z_min": z_min, "z_max": z_max,
            "volume":      float(STOPE_VOLUME),
            "tonnes":      round(tonnes,     2),
            "gold_grams":  round(gold_grams, 2),
            "gold_oz":     round(gold_grams / 31.1035, 2),
            "avg_grade":   round(float(wag_grid[xi, yi, zi]), 4),
            "cutoff_used": float(cutoff_grade),
        })

    return stopes
