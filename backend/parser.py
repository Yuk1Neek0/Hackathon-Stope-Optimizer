"""
parser.py — Load CSV block model and build 3D numpy grids.

Supports two modes:
  1. Auto-detect: infers grid origin, cell size, and dimensions from the CSV data itself.
     Works with any block model that has XC, YC, ZC, AU, DENSITY columns.
  2. Legacy hardcoded: falls back to known constants for the hackathon dataset.

Expected CSV format:
  - 3 header/metadata rows (skipped)
  - Columns: XC, YC, ZC, AU, DENSITY  (case-insensitive)
  - Block centroids on a regular grid with uniform cell size

Uses Polars for CSV parsing (~8-10× faster than pandas at large scale,
much lower peak memory due to lazy string parsing and columnar layout).
"""

import io
import numpy as np
import polars as pl

try:
    import rust_core as _rust_core
    _HAS_RUST = True
except ImportError:
    _HAS_RUST = False

# Hackathon dataset constants (used as fallback / reference)
CELL_SIZE    = 5        # metres — uniform for this dataset
VOL_PER_BLOCK = CELL_SIZE ** 3   # 125 m³

DEFAULT_GRADE   = 0.0   # g/t  (missing blocks)
DEFAULT_DENSITY = 2.8   # t/m³ (missing blocks)


def load_block_model(csv_path: str):
    """
    Load block model CSV (skip 3 metadata rows) and build 3D grids.
    Returns: (grade_grid, density_grid, x_coords, y_coords, z_coords)
    """
    df = pl.read_csv(csv_path, skip_rows=3, infer_schema_length=10000)
    return build_3d_grid(df)


def load_block_model_from_bytes(data: bytes):
    """
    Load block model from raw CSV bytes (used by the upload endpoint).
    Tries skiprows=3 first; if columns are missing, retries with skiprows=0.
    Returns: (grade_grid, density_grid, x_coords, y_coords, z_coords)
    """
    required = {"XC", "YC", "ZC", "AU", "DENSITY"}
    for skip in (3, 2, 1, 0):
        try:
            df = pl.read_csv(io.BytesIO(data), skip_rows=skip, infer_schema_length=10000)
            df = df.rename({c: c.strip().upper() for c in df.columns})
            if required.issubset(set(df.columns)):
                return build_3d_grid(df)
        except Exception:
            continue
    raise ValueError(
        "CSV must contain columns: XC, YC, ZC, AU, DENSITY  "
        "(after skipping up to 3 header rows)"
    )


def build_3d_grid(df: pl.DataFrame):
    """
    Convert block model dataframe into 3D numpy grids.

    Uses Rust/Rayon (build_grids_rs) when available for parallel cell-size
    detection and parallel scatter.  Falls back to vectorised NumPy otherwise.

    Returns: (grade_grid, density_grid, x_coords, y_coords, z_coords)
    """
    # Normalise column names
    df = df.rename({c: c.strip().upper() for c in df.columns})

    xv = df["XC"]     .fill_null(0.0).cast(pl.Float64).to_numpy()
    yv = df["YC"]     .fill_null(0.0).cast(pl.Float64).to_numpy()
    zv = df["ZC"]     .fill_null(0.0).cast(pl.Float64).to_numpy()
    au = df["AU"]     .fill_null(DEFAULT_GRADE  ).cast(pl.Float64).to_numpy()
    dn = df["DENSITY"].fill_null(DEFAULT_DENSITY).cast(pl.Float64).to_numpy()

    if _HAS_RUST:
        # Parallel path: cell-size detection + scatter all done in Rust/Rayon
        grade_grid, density_grid, x_min, y_min, z_min, cs, nx, ny, nz = \
            _rust_core.build_grids_rs(xv, yv, zv, au, dn)
    else:
        # NumPy fallback
        def _cell_size(arr):
            u = np.unique(arr)
            if len(u) < 2:
                return CELL_SIZE
            diffs = np.diff(u)
            return float(np.min(diffs[diffs > 0]))

        cs = min(_cell_size(xv), _cell_size(yv), _cell_size(zv))
        if cs <= 0:
            cs = CELL_SIZE

        x_min, x_max = xv.min(), xv.max()
        y_min, y_max = yv.min(), yv.max()
        z_min, z_max = zv.min(), zv.max()
        nx = int(round((x_max - x_min) / cs)) + 1
        ny = int(round((y_max - y_min) / cs)) + 1
        nz = int(round((z_max - z_min) / cs)) + 1

        grade_grid   = np.full((nx, ny, nz), DEFAULT_GRADE,   dtype=np.float32)
        density_grid = np.full((nx, ny, nz), DEFAULT_DENSITY, dtype=np.float32)

        xi = np.round((xv - x_min) / cs).astype(int)
        yi = np.round((yv - y_min) / cs).astype(int)
        zi = np.round((zv - z_min) / cs).astype(int)
        valid = (xi >= 0) & (xi < nx) & (yi >= 0) & (yi < ny) & (zi >= 0) & (zi < nz)
        grade_grid  [xi[valid], yi[valid], zi[valid]] = au[valid].astype(np.float32)
        density_grid[xi[valid], yi[valid], zi[valid]] = dn[valid].astype(np.float32)

    x_coords = np.array([x_min + i * cs for i in range(nx)], dtype=np.float64)
    y_coords = np.array([y_min + i * cs for i in range(ny)], dtype=np.float64)
    z_coords = np.array([z_min + i * cs for i in range(nz)], dtype=np.float64)

    return grade_grid, density_grid, x_coords, y_coords, z_coords
