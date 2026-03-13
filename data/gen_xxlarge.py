"""
gen_xxlarge.py — Generate a synthetic XXL block model (800 × 90 × 500 = 36M blocks).

4× the volume of xlarge (400×90×250).  Represents a world-class underground
gold deposit with 5 ore shoots across a wider strike length and depth extent.

Ore body model:
  • 5 steeply-dipping high-grade ore shoots with Gaussian grade envelopes.
  • Two shoot clusters simulate en-echelon vein arrays (common in real deposits).
  • Background log-normal grade tail (0.5–3 g/t) fills waste zones.
  • Density correlated with grade: sulphide-replacement halos → higher density.

Output CSV: 3 header rows + data rows, matching the existing large-model format:
  IJK, XC, YC, ZC, XINC, YINC, ZINC, AU, DENSITY
"""

import numpy as np
import os
import time
import io as _io

# ── Grid parameters ──────────────────────────────────────────────────────────
CELL       = 5            # 5-m blocks
NX, NY, NZ = 800, 90, 500            # blocks → 36M total
X0, Y0, Z0 = 4502.5, 3602.5, -597.5  # same origin as existing datasets

OUT = os.path.join(os.path.dirname(__file__), "Large Block Model - xxlarge.csv")

rng = np.random.default_rng(99)

print(f"Grid: {NX}×{NY}×{NZ} = {NX*NY*NZ:,} blocks")
print(f"Estimated CSV size: ~{NX*NY*NZ*50/1e9:.1f} GB")
t0 = time.perf_counter()

# ── Coordinate arrays ────────────────────────────────────────────────────────
xn = np.arange(NX, dtype=np.float32) / (NX - 1)
yn = np.arange(NY, dtype=np.float32) / (NY - 1)
zn = np.arange(NZ, dtype=np.float32) / (NZ - 1)

xi_coords = X0 + np.arange(NX) * CELL
yi_coords = Y0 + np.arange(NY) * CELL
zi_coords = Z0 + np.arange(NZ) * CELL

# ── Ore shoots: [yc, zc_base, zc_slope, sy, sz, peak] ───────────────────────
# 5 shoots — two western clusters + three eastern clusters
# mimics en-echelon vein arrays with plunge reversal at mid-deposit
shoots = [
    # Western array (xn ≈ 0–0.5 dominant)
    (0.20, 0.25, 0.55,  0.06, 0.10, 24.0),
    (0.45, 0.40, 0.50,  0.07, 0.13, 20.0),
    # Eastern array (xn ≈ 0.5–1.0 dominant)
    (0.60, 0.55, 0.45,  0.06, 0.11, 22.0),
    (0.35, 0.65, 0.40,  0.05, 0.09, 18.0),
    # Deep central shoot (plunges steeply, present throughout)
    (0.50, 0.20, 0.70,  0.04, 0.08, 28.0),
]

# ── Pre-allocate 2D slice arrays ─────────────────────────────────────────────
grade_2d   = np.empty((NY, NZ), dtype=np.float32)
density_2d = np.empty((NY, NZ), dtype=np.float32)
YN2, ZN2   = np.meshgrid(yn, zn, indexing='ij')   # (NY, NZ)

print("Writing CSV...")
with open(OUT, "w", buffering=32 * 1024 * 1024) as f:
    f.write(f"Generated XXL block model — {NX}x{NY}x{NZ} 5m blocks\n")
    f.write("Gold deposit simulation with 5 ore shoots; cell=5m\n")
    f.write("Units: metres / g/t Au / t/m3\n")
    f.write("IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY\n")

    ijk_base = 0
    n_slice  = NY * NZ

    for ix in range(NX):
        xni = float(xn[ix])

        # ── Grade: sum of shoot envelopes ────────────────────────────────────
        grade_2d[:] = 0.0
        for yc, zc_base, zc_slope, sy, sz, peak in shoots:
            # Shoots plunge and twist along X
            zc = zc_base + zc_slope * (1.0 - xni)
            # Slight Y drift to create en-echelon geometry
            yc_x = yc + 0.05 * np.sin(xni * np.pi * 2)
            dy = (YN2 - yc_x) / sy
            dz = (ZN2 - zc)   / sz
            grade_2d += (peak * np.exp(-0.5 * (dy*dy + dz*dz))).astype(np.float32)

        # ── Background log-normal ────────────────────────────────────────────
        bg = np.exp(rng.standard_normal((NY, NZ)).astype(np.float32) * 0.7 + 0.5)
        grade_2d += bg.clip(0.3, 4.0)
        np.clip(grade_2d, 0.5, 28.0, out=grade_2d)

        # ── Density: sulphide correlation ────────────────────────────────────
        np.multiply(grade_2d, 0.007, out=density_2d)
        density_2d += 2.66
        np.clip(density_2d, 2.66, 2.84, out=density_2d)

        # ── Build CSV rows for this X slice ──────────────────────────────────
        ijk_arr = np.arange(ijk_base + 1, ijk_base + n_slice + 1, dtype=np.int32)
        xc_arr  = np.full(n_slice, xi_coords[ix], dtype=np.float32)
        yc_arr  = np.repeat(yi_coords, NZ).astype(np.float32)
        zc_arr  = np.tile(zi_coords, NY).astype(np.float32)
        inc_arr = np.full(n_slice, CELL, dtype=np.int32)

        buf = np.column_stack([
            ijk_arr, xc_arr, yc_arr, zc_arr,
            inc_arr, inc_arr, inc_arr,
            grade_2d.ravel(), density_2d.ravel(),
        ])
        sio = _io.BytesIO()
        np.savetxt(sio, buf,
                   fmt=["%d", "%.1f", "%.1f", "%.1f",
                        "%d", "%d", "%d", "%.6f", "%.2f"],
                   delimiter=",", newline="\n")
        f.write(sio.getvalue().decode("ascii"))
        ijk_base += n_slice

        if (ix + 1) % 80 == 0:
            elapsed = time.perf_counter() - t0
            pct = (ix + 1) / NX
            eta = elapsed / pct * (1 - pct)
            mb  = os.path.getsize(OUT) / 1e6
            print(f"  {pct*100:.0f}%  ({ijk_base:,} rows)  {mb:.0f} MB  ETA {eta:.0f}s")

elapsed  = time.perf_counter() - t0
file_mb  = os.path.getsize(OUT) / 1e6
print(f"\nDone in {elapsed:.1f}s")
print(f"File size: {file_mb:.0f} MB  ({file_mb/1024:.2f} GB)")
print(f"Blocks: {NX*NY*NZ:,}")
print(f"Path: {OUT}")
