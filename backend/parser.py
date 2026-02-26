"""
parser.py — Load CSV block model and build 3D numpy grids.

Grid layout (from metadata):
  Origin:    X=4550, Y=3650, Z=-430
  Cell size: 5m uniform
  Dimensions: 106 (X) × 170 (Y) × 94 (Z)

Centroid coords:
  X: 4552.5, 4557.5, … 5077.5
  Y: 3652.5, 3657.5, … 4497.5
  Z: -427.5, -422.5, …   37.5

Missing blocks filled with: grade=0.0 g/t, density=2.8 t/m³
"""

import numpy as np
import pandas as pd

# Model metadata (from CSV header rows)
ORIGIN_X, ORIGIN_Y, ORIGIN_Z = 4550, 3650, -430
CELL_SIZE = 5
NX, NY, NZ = 106, 170, 94

DEFAULT_GRADE   = 0.0   # g/t  (missing blocks)
DEFAULT_DENSITY = 2.8   # t/m³ (missing blocks — differs from ore density 2.9)

VOL_PER_BLOCK = CELL_SIZE ** 3  # 125 m³


def load_block_model(csv_path: str):
    """
    Load block model CSV (skip 3 metadata rows) and build 3D grids.
    Returns: (grade_grid, density_grid, x_coords, y_coords, z_coords)
    """
    df = pd.read_csv(csv_path, skiprows=3)
    return build_3d_grid(df)


def build_3d_grid(df: pd.DataFrame):
    """
    Convert block model dataframe into 3D numpy grids.
    Uses vectorised index assignment — fast even for 97k blocks.
    """
    # Full grid centroid coordinates from metadata
    x_coords = np.array([ORIGIN_X + CELL_SIZE / 2 + i * CELL_SIZE for i in range(NX)])
    y_coords = np.array([ORIGIN_Y + CELL_SIZE / 2 + i * CELL_SIZE for i in range(NY)])
    z_coords = np.array([ORIGIN_Z + CELL_SIZE / 2 + i * CELL_SIZE for i in range(NZ)])

    # Initialise with defaults
    grade_grid   = np.full((NX, NY, NZ), DEFAULT_GRADE,   dtype=np.float32)
    density_grid = np.full((NX, NY, NZ), DEFAULT_DENSITY, dtype=np.float32)

    # Compute integer grid indices for each data row (vectorised)
    xi = np.round((df["XC"].values - (ORIGIN_X + CELL_SIZE / 2)) / CELL_SIZE).astype(int)
    yi = np.round((df["YC"].values - (ORIGIN_Y + CELL_SIZE / 2)) / CELL_SIZE).astype(int)
    zi = np.round((df["ZC"].values - (ORIGIN_Z + CELL_SIZE / 2)) / CELL_SIZE).astype(int)

    # Drop any rows outside the defined grid (shouldn't happen with valid data)
    valid = (xi >= 0) & (xi < NX) & (yi >= 0) & (yi < NY) & (zi >= 0) & (zi < NZ)
    xi, yi, zi = xi[valid], yi[valid], zi[valid]

    grade_grid  [xi, yi, zi] = df["AU"     ].values[valid].astype(np.float32)
    density_grid[xi, yi, zi] = df["DENSITY"].values[valid].astype(np.float32)

    return grade_grid, density_grid, x_coords, y_coords, z_coords
