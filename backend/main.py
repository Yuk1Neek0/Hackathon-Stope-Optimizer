"""
main.py — OreVista FastAPI backend.

Startup:
  1. Load block model CSV (skiprows=3).
  2. Build 3D grade/density grids.
  3. Pre-compute WAG, tonnes, gold, waste grids (the slow O(n) step).
  All subsequent requests are fast re-filters on the pre-computed grids.

Endpoints:
  POST /api/optimize        — run with given cutoff, return stopes + summary
  GET  /api/export/dxf      — download DXF for given cutoff
  GET  /api/export/csv      — download CSV report for given cutoff
  POST /api/compare         — compare two cutoff grades side by side
  GET  /api/status          — health check (model loaded flag)
  GET  /api/blocks          — raw block model for ore body overlay
"""

import os
import time
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

import numpy as np
import parser   as blk
import optimizer as opt
import exporter  as exp
import reporter  as rep

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("orevista")

# ---------------------------------------------------------------------------
# Global cache (populated at startup)
# ---------------------------------------------------------------------------

_state: dict = {
    "loaded":            False,
    "grade_grid":        None,
    "density_grid":      None,
    "x_coords":          None,
    "y_coords":          None,
    "z_coords":          None,
    "wag_grid":          None,
    "tonnes_grid":       None,
    "gold_grid":         None,
    "waste_grid":        None,
    "avg_density_grid":  None,
    "load_time_s":       None,
}

CSV_PATH = os.environ.get(
    "BLOCK_MODEL_CSV",
    os.path.join(os.path.dirname(__file__), "..", "data", "Hackathon 2026 - Block Model.csv"),
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load and pre-compute on startup so every request is fast."""
    log.info("Loading block model from: %s", CSV_PATH)
    t0 = time.perf_counter()

    grade, density, xc, yc, zc          = blk.load_block_model(CSV_PATH)
    wag, tonnes, gold, waste, avg_den   = opt.precompute(grade, density)

    elapsed = time.perf_counter() - t0
    log.info("Block model loaded & WAG grid pre-computed in %.2fs", elapsed)
    log.info("WAG grid shape: %s  |  non-zero positions: %d", wag.shape, (wag > 0).sum())

    _state.update({
        "loaded":           True,
        "grade_grid":       grade,
        "density_grid":     density,
        "x_coords":         xc,
        "y_coords":         yc,
        "z_coords":         zc,
        "wag_grid":         wag,
        "tonnes_grid":      tonnes,
        "gold_grid":        gold,
        "waste_grid":       waste,
        "avg_density_grid": avg_den,
        "load_time_s":      round(elapsed, 2),
    })
    yield


app = FastAPI(title="OreVista API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class OptimizeRequest(BaseModel):
    cutoff_grade:  float      = Field(default=10.0, ge=0.0)
    z_start:       int | None = Field(default=None, ge=0, le=5,
                                      description="Z level offset 0-5. None = auto-select best.")
    pillar_blocks: int        = Field(default=1, ge=0, le=4,
                                      description="Min pillar gap in blocks (0=none, 1=5m, 2=10m).")

class CompareRequest(BaseModel):
    cutoff_a: float = Field(default=10.0, ge=0.0)
    cutoff_b: float = Field(default=8.0,  ge=0.0)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _require_loaded():
    if not _state["loaded"]:
        raise HTTPException(status_code=503, detail="Block model not loaded yet")


def _run_cutoff(cutoff: float, z_start: int | None = None,
                pillar_blocks: int = 1) -> tuple[list[dict], dict]:
    t0 = time.perf_counter()
    stopes, z_used = opt.extract_stopes(
        _state["wag_grid"],
        _state["tonnes_grid"],
        _state["gold_grid"],
        _state["waste_grid"],
        _state["avg_density_grid"],
        _state["x_coords"],
        _state["y_coords"],
        _state["z_coords"],
        cutoff,
        z_start=z_start,
        pillar_blocks=pillar_blocks,
    )
    summary = rep.generate_summary(stopes, z_used)
    summary["runtime_ms"] = round((time.perf_counter() - t0) * 1000, 1)
    return stopes, summary


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/status")
def status():
    return {
        "loaded":      _state["loaded"],
        "load_time_s": _state["load_time_s"],
        "stope_dims":  {
            "length_m":    opt.STOPE_LENGTH_M,
            "height_m":    opt.STOPE_HEIGHT_M,
            "thickness_m": opt.STOPE_THICKNESS_M,
        },
    }


@app.post("/api/optimize")
def optimize(req: OptimizeRequest):
    _require_loaded()
    stopes, summary = _run_cutoff(req.cutoff_grade, req.z_start, req.pillar_blocks)
    log.info("cutoff=%.1f z_start=%s pillar=%d → %d stopes in %s ms",
             req.cutoff_grade, summary["z_start_index"], req.pillar_blocks,
             len(stopes), summary["runtime_ms"])
    return {"stopes": stopes, "summary": summary}


@app.get("/api/export/dxf")
def export_dxf(cutoff: float = 10.0, z_start: int | None = None):
    _require_loaded()
    stopes, _ = _run_cutoff(cutoff, z_start)
    dxf_bytes = exp.export_dxf(stopes)
    filename  = f"orevista_stopes_cutoff_{cutoff}gt.dxf"
    return Response(
        content=dxf_bytes,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/export/csv")
def export_csv(cutoff: float = 10.0, z_start: int | None = None):
    _require_loaded()
    stopes, summary = _run_cutoff(cutoff, z_start)
    csv_bytes = exp.export_csv(stopes, summary)
    filename  = f"orevista_report_cutoff_{cutoff}gt.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/compare")
def compare(req: CompareRequest):
    _require_loaded()
    stopes_a, summary_a = _run_cutoff(req.cutoff_a)
    stopes_b, summary_b = _run_cutoff(req.cutoff_b)
    return {
        "scenario_a": {"cutoff": req.cutoff_a, "stopes": stopes_a, "summary": summary_a},
        "scenario_b": {"cutoff": req.cutoff_b, "stopes": stopes_b, "summary": summary_b},
    }


@app.get("/api/blocks")
def get_blocks(min_grade: float = 0.0):
    """Raw block model data for ore-body overlay in the 3D viewer."""
    _require_loaded()
    g  = _state["grade_grid"]
    d  = _state["density_grid"]
    xc = _state["x_coords"]
    yc = _state["y_coords"]
    zc = _state["z_coords"]

    xi, yi, zi = np.where((d > 2.85) & (g >= min_grade))

    return {
        "x":     xc[xi].tolist(),
        "y":     yc[yi].tolist(),
        "z":     zc[zi].tolist(),
        "grade": g[xi, yi, zi].tolist(),
        "count": int(len(xi)),
    }
