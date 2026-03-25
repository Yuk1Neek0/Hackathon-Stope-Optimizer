"""
gen_xlarge.py — Generate a synthetic XL block model (400 × 90 × 250 = 9M blocks).

Ore body model:
  • 3 steeply-dipping high-grade ore shoots (vein-style), each with a
    Gaussian grade envelope in Y and Z.  The shoots plunge at 75° and
    twist slightly in X to mimic a real deposit.
  • Background log-normal grade tail (~0.5-3 g/t) fills the waste zones.
  • Density correlated with grade: high-grade → higher density (sulphide
    replacement), waste → 2.66-2.70 t/m³.

Output CSV: 3 header rows + data rows, matching the large-model format:
  IJK, XC, YC, ZC, XINC, YINC, ZINC, AU, DENSITY
"""

import numpy as np
import os
import time

# ── Grid parameters ─────────────────────────────────────────────────────────
CELL   = 5          # 5-m blocks
NX, NY, NZ = 420, 100, 250         # blocks → 10.5M total → ~500 MB
X0, Y0, Z0 = 4502.5, 3602.5, -597.5   # same origin as existing datasets

OUT = os.path.join(os.path.dirname(__file__), "Large Block Model - xlarge500.csv")

rng = np.random.default_rng(42)

print(f"Grid: {NX}×{NY}×{NZ} = {NX*NY*NZ:,} blocks")
t0 = time.perf_counter()

# ── Coordinate arrays ────────────────────────────────────────────────────────
xn = np.arange(NX, dtype=np.float32) / (NX - 1)
yn = np.arange(NY, dtype=np.float32) / (NY - 1)
zn = np.arange(NZ, dtype=np.float32) / (NZ - 1)

# ── Build grade model slice-by-slice in X (keeps peak RAM low) ──────────────
# Ore shoots: [yc, zc_base, zc_slope, sy, sz, peak]
shoots = [
    (0.25, 0.30, 0.60, 0.06, 0.12, 22.0),
    (0.55, 0.50, 0.50, 0.07, 0.14, 18.0),
    (0.80, 0.70, 0.45, 0.05, 0.10, 25.0),
]

# Pre-allocate 2D slice arrays
grade_2d   = np.empty((NY, NZ), dtype=np.float32)
density_2d = np.empty((NY, NZ), dtype=np.float32)
YN2, ZN2   = np.meshgrid(yn, zn, indexing='ij')   # (NY, NZ)

xi_coords = X0 + np.arange(NX) * CELL
yi_coords = Y0 + np.arange(NY) * CELL
zi_coords = Z0 + np.arange(NZ) * CELL

# One big block to store all centroids for vectorised IJK
# We write chunk-by-chunk to keep memory reasonable
print("Writing CSV...")

with open(OUT, "w", buffering=16*1024*1024) as f:
    # 3 header/metadata rows (skipped by parser.py)
    f.write(f"Generated XL block model — {NX}x{NY}x{NZ} 5m blocks (~500 MB)\n")
    f.write("Gold deposit simulation with 3 ore shoots; cell=5m\n")
    f.write("Units: metres / g/t Au / t/m3\n")
    f.write("IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY\n")

    ijk_base = 0

    for ix in range(NX):
        xni = float(xn[ix])

        # Grade: sum of shoot envelopes
        grade_2d[:] = 0.0
        for (yc, zc_base, zc_slope, sy, sz, peak) in shoots:
            zc = zc_base + zc_slope * (1.0 - xni)   # plunge along X
            dy = (YN2 - yc) / sy
            dz = (ZN2 - zc) / sz
            grade_2d += (peak * np.exp(-0.5 * (dy*dy + dz*dz))).astype(np.float32)

        # Background log-normal
        bg = np.exp(rng.standard_normal((NY, NZ)).astype(np.float32) * 0.7 + 0.5)
        grade_2d += bg.clip(0.3, 4.0)
        np.clip(grade_2d, 0.5, 25.0, out=grade_2d)

        # Density
        np.multiply(grade_2d, 0.008, out=density_2d)
        density_2d += 2.66
        np.clip(density_2d, 2.66, 3.10, out=density_2d)

        # Vectorised row building using numpy column_stack + savetxt-style
        # Build index + coord columns
        n_slice = NY * NZ
        ijk_arr = np.arange(ijk_base + 1, ijk_base + n_slice + 1, dtype=np.int32)
        xc_arr  = np.full(n_slice, xi_coords[ix], dtype=np.float32)
        yc_arr  = np.repeat(yi_coords, NZ).astype(np.float32)
        zc_arr  = np.tile(zi_coords, NY).astype(np.float32)
        inc_arr = np.full(n_slice, 5, dtype=np.int32)
        au_arr  = grade_2d.ravel()
        dn_arr  = density_2d.ravel()

        # Format as CSV using numpy — fast C-level formatting
        buf = np.column_stack([
            ijk_arr, xc_arr, yc_arr, zc_arr,
            inc_arr, inc_arr, inc_arr,
            au_arr, dn_arr,
        ])
        # numpy savetxt to an in-memory buffer, then write
        import io as _io
        sio = _io.BytesIO()
        np.savetxt(sio, buf,
                   fmt=["%d", "%.1f", "%.1f", "%.1f", "%d", "%d", "%d", "%.6f", "%.2f"],
                   delimiter=",", newline="\n")
        f.write(sio.getvalue().decode("ascii"))

        ijk_base += n_slice

        if (ix + 1) % 50 == 0:
            elapsed = time.perf_counter() - t0
            pct = (ix + 1) / NX
            eta = elapsed / pct * (1 - pct)
            print(f"  {pct*100:.0f}%  ({ijk_base:,} rows)  ETA {eta:.0f}s")

elapsed = time.perf_counter() - t0
file_mb = os.path.getsize(OUT) / 1e6
print(f"\nDone in {elapsed:.1f}s")
print(f"File size: {file_mb:.0f} MB  ({file_mb/1024:.2f} GB)")
print(f"Path: {OUT}")
