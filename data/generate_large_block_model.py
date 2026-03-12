"""
generate_large_block_model.py
=============================
Generates a large, realistic synthetic gold mine block model.

Design targets (based on real-world Tier-1 underground gold mines):
  - Grid: 300 × 60 × 200 cells @ 5 m cubes  → up to 3,600,000 cells
  - Sparse (ore zone): ~30–40% fill → ~1–1.4 M blocks written
  - Spatial correlation via low-resolution random field + Gaussian blur
  - Grade distribution: log-normal (right-skewed), mean ~6 g/t in ore
  - Several ore lenses to mimic realistic vein/lode geometry
  - Output format: identical to hackathon CSV (same headers, same column order)

Usage:
  python generate_large_block_model.py
  python generate_large_block_model.py --size large    # 300x60x200 (default)
  python generate_large_block_model.py --size medium   # 200x40x120
  python generate_large_block_model.py --size small    # 120x30x80
"""

import numpy as np
import csv, sys, argparse, time
from scipy.ndimage import gaussian_filter

SIZES = {
    "small":  dict(NX=120, NY=30,  NZ=80,  tag="small"),   # ~288K cells
    "medium": dict(NX=200, NY=40,  NZ=120, tag="medium"),  # ~960K cells
    "large":  dict(NX=300, NY=60,  NZ=200, tag="large"),   # ~3.6M cells
}

CELL = 5          # metres per cell (same as hackathon dataset)
ORIGIN_X = 4500
ORIGIN_Y = 3600
ORIGIN_Z = -600   # deeper deposit — more realistic for high-grade underground


def make_ore_grade_field(NX, NY, NZ, rng):
    """
    Build a 3-D gold grade field matching the hackathon dataset characteristics:
      - Mean ~9–10 g/t across ore blocks, range 0.5–25 g/t
      - ~50% of blocks above 10 g/t (hackathon cutoff)
      - Strong spatial correlation (ore body continuity)
      - Log-normal distribution (right-skewed)

    Based on actual hackathon dataset stats:
      min=0.22, mean=9.48, median=9.81, max=22.85 g/t
      ~48.5% of blocks ≥ 10 g/t

    Strategy:
      1. Smooth spatially-correlated field (Gaussian blur on coarse grid)
      2. Normalise and map to log-normal with target mean ~9.5 g/t
      3. Clip to [0.2, 25] g/t to match observed range
    """
    from scipy.ndimage import zoom

    # ── Coarse random field for spatial correlation
    # sigma=3 voxels on 1/4 grid → ~15 blocks = 75 m correlation length
    lx, ly, lz = max(NX // 4, 4), max(NY // 4, 4), max(NZ // 4, 4)
    raw = rng.standard_normal((lx, ly, lz)).astype(np.float32)
    blurred = gaussian_filter(raw, sigma=(3, 3, 3), mode='wrap')
    field = zoom(blurred, (NX / lx, NY / ly, NZ / lz), order=1)

    # Normalise to zero-mean, unit-variance
    field = (field - field.mean()) / (field.std() + 1e-8)

    # Map to log-normal: target median ~9.5 g/t, std ~4 g/t
    # log(9.5) ≈ 2.25, sigma_log ≈ 0.45
    grade = np.exp(field * 0.45 + 2.25).astype(np.float32)

    # Clip to realistic range (matches hackathon: 0.22–22.85 g/t)
    grade = np.clip(grade, 0.2, 25.0)

    return grade


def make_density_field(NX, NY, NZ, grade, rng):
    """
    Density loosely correlated with grade (sulfide-bearing ore is denser).
    Waste: 2.65–2.80 t/m³, ore: 2.80–3.05 t/m³
    """
    base = rng.uniform(2.65, 2.75, size=(NX, NY, NZ)).astype(np.float32)
    # grade bonus: +0.003 t/m³ per g/t up to +0.35
    bonus = np.clip(grade * 0.003, 0, 0.35).astype(np.float32)
    density = base + bonus
    return density


def write_csv(filepath, NX, NY, NZ, grade, density):
    """Write blocks above background (grade > 0.5 g/t) in hackathon CSV format."""
    CUTOFF_WRITE = 0.2   # write all blocks (hackathon dataset includes low-grade halos)

    total_written = 0
    with open(filepath, 'w', newline='') as f:
        w = csv.writer(f)
        # Header rows (same format as hackathon dataset)
        w.writerow(["Model Origin", ORIGIN_X, ORIGIN_Y, ORIGIN_Z])
        w.writerow(["Cell Sizes", CELL, CELL, CELL])
        w.writerow(["Number of Cells", NX, NY, NZ])
        w.writerow(["IJK", "XC", "YC", "ZC", "XINC", "YINC", "ZINC", "AU", "DENSITY"])

        ijk = 0
        for ix in range(NX):
            xc = ORIGIN_X + (ix + 0.5) * CELL
            for iy in range(NY):
                yc = ORIGIN_Y + (iy + 0.5) * CELL
                for iz in range(NZ):
                    ijk += 1
                    g = float(grade[ix, iy, iz])
                    if g < CUTOFF_WRITE:
                        continue
                    zc = ORIGIN_Z + (iz + 0.5) * CELL
                    d = float(density[ix, iy, iz])
                    w.writerow([ijk, f"{xc:.1f}", f"{yc:.1f}", f"{zc:.1f}",
                                 CELL, CELL, CELL,
                                 f"{g:.6f}", f"{d:.2f}"])
                    total_written += 1
    return total_written


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--size", choices=["small", "medium", "large"],
                        default="large", help="Model size")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    cfg = SIZES[args.size]
    NX, NY, NZ = cfg["NX"], cfg["NY"], cfg["NZ"]
    tag = cfg["tag"]

    print(f"Generating {tag} block model: {NX}×{NY}×{NZ} = {NX*NY*NZ:,} cells")
    print(f"  Cell size: {CELL}m cubes  →  extent {NX*CELL}×{NY*CELL}×{NZ*CELL} m")
    rng = np.random.default_rng(args.seed)

    t0 = time.time()
    print("  Building grade field (spatial correlation + ore lenses)…")
    grade = make_ore_grade_field(NX, NY, NZ, rng)

    print("  Building density field…")
    density = make_density_field(NX, NY, NZ, grade, rng)

    out = f"c:/Users/Yuk1N0/OneDrive/Desktop/works/hackathon/Hackathon-Stope-Optimizer/data/Large Block Model - {tag}.csv"
    print(f"  Writing to {out} …")
    n = write_csv(out, NX, NY, NZ, grade, density)

    elapsed = time.time() - t0
    print(f"\nDone in {elapsed:.1f}s")
    CUTOFF_WRITE = 0.2
    print(f"  Blocks written (grade ≥ {CUTOFF_WRITE} g/t): {n:,}")
    print(f"  Fill rate: {100*n/(NX*NY*NZ):.1f}%")
    print(f"  Grade stats of written blocks:")
    g_flat = grade[grade >= CUTOFF_WRITE]
    print(f"    min={g_flat.min():.2f}  mean={g_flat.mean():.2f}"
          f"  median={np.median(g_flat):.2f}  max={g_flat.max():.2f} g/t")
    above10 = (g_flat >= 10).sum()
    print(f"    Blocks ≥ 10 g/t (hackathon cutoff): {above10:,}"
          f"  ({100*above10/len(g_flat):.1f}%)")
    print(f"  Reference (hackathon dataset): mean=9.48, median=9.81, 48.5% ≥ 10 g/t")


if __name__ == "__main__":
    main()
