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

import httpx
from fastapi import FastAPI, HTTPException, UploadFile, File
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
    "processing":        False,   # True while upload is being parsed/computed
    "filename":          None,    # name of currently loaded file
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

class EconomicParams(BaseModel):
    # Defaults reflect 2026 industry benchmarks for underground hard-rock Au mines
    gold_price_usd:         float = Field(default=5200.0, ge=0.0,        description="Gold spot price USD/oz")
    mining_cost_per_t:      float = Field(default=50.0,   ge=0.0,        description="Mining cost USD/tonne mined (drill+blast+muck+haul)")
    processing_cost_per_t:  float = Field(default=18.0,   ge=0.0,        description="Processing cost USD/tonne milled (crush+leach+CIL)")
    refining_cost_per_oz:   float = Field(default=20.0,   ge=0.0,        description="Refining + transport USD/oz recovered (smelt+logistics)")
    metallurgical_recovery: float = Field(default=0.92,   ge=0.0, le=1.0, description="Met recovery fraction 0–1 (cyanide leach typical 88–95%)")
    royalty_pct:            float = Field(default=0.03,   ge=0.0, le=1.0, description="Royalty as fraction of NSR (govt royalty typical 2–5%)")
    dilution_factor:        float = Field(default=0.15,   ge=0.0, le=0.5, description="Waste dilution fraction at stope walls (typical 10–25%)")
    mining_recovery:        float = Field(default=0.90,   ge=0.0, le=1.0, description="Fraction of ore tonnes actually extracted (typical 85–95%)")
    payable_pct:            float = Field(default=0.995,  ge=0.5, le=1.0, description="Smelter payable fraction of recovered gold (typical Au: 99.5%)")
    ga_cost_per_t:          float = Field(default=5.0,    ge=0.0,        description="G&A overhead USD/tonne mined (corporate + site admin, typical $3–8/t)")
    sustaining_capex_per_t: float = Field(default=5.0,    ge=0.0,        description="Sustaining capital USD/tonne mined (development + equipment, typical $3–8/t)")
    use_nsv_filter:         bool  = Field(default=False,                  description="Filter by NSV>0 (profit-based) instead of WAG>=cutoff")
    nsv_min_usd:            float = Field(default=0.0,    ge=0.0,        description="Minimum NSV per stope in USD (0 = any profitable stope)")
    nsv_max_usd:            float = Field(default=0.0,    ge=0.0,        description="Maximum NSV per stope in USD (0 = no upper limit)")

class OptimizeRequest(BaseModel):
    cutoff_grade:  float        = Field(default=10.0, ge=0.0, description="WAG cutoff grade g/t Au (Part 1 mandatory: 10 g/t)")
    z_start:       int | None   = Field(default=None, ge=0, le=5,
                                        description="Z level offset 0-5. None = auto-select best.")
    pillar_blocks: int          = Field(default=1, ge=0, le=4,
                                        description="Min pillar gap in blocks (0=none, 1=5m, 2=10m).")
    economics:     EconomicParams = Field(default_factory=EconomicParams)

class CompareRequest(BaseModel):
    cutoff_a:   float         = Field(default=3.0,  ge=0.0)
    cutoff_b:   float         = Field(default=1.5,  ge=0.0)
    economics_a: EconomicParams = Field(default_factory=EconomicParams)
    economics_b: EconomicParams = Field(default_factory=EconomicParams)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _require_loaded():
    if not _state["loaded"]:
        raise HTTPException(status_code=503, detail="Block model not loaded yet")


def _run_cutoff(cutoff: float, z_start: int | None = None,
                pillar_blocks: int = 1,
                economics: "EconomicParams | None" = None) -> tuple[list[dict], dict]:
    t0 = time.perf_counter()
    econ = economics or EconomicParams()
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
        economics=econ.model_dump(),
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
        "processing":  _state["processing"],
        "filename":    _state["filename"],
        "load_time_s": _state["load_time_s"],
        "stope_dims":  {
            "length_m":    opt.STOPE_LENGTH_M,
            "height_m":    opt.STOPE_HEIGHT_M,
            "thickness_m": opt.STOPE_THICKNESS_M,
        },
    }


@app.post("/api/upload")
async def upload_block_model(file: UploadFile = File(...)):
    """
    Accept a CSV block model upload, rebuild all grids, and replace _state.
    The file must contain columns: XC, YC, ZC, AU, DENSITY.
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")

    _state["loaded"]     = False
    _state["processing"] = True
    _state["filename"]   = file.filename

    try:
        data = await file.read()
        t0 = time.perf_counter()

        grade, density, xc, yc, zc = blk.load_block_model_from_bytes(data)
        wag, tonnes, gold, waste, avg_den = opt.precompute(grade, density)

        elapsed = time.perf_counter() - t0
        log.info("Uploaded '%s' processed in %.2fs — grid %s",
                 file.filename, elapsed, wag.shape)

        _state.update({
            "loaded":           True,
            "processing":       False,
            "filename":         file.filename,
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
        return {
            "ok":          True,
            "filename":    file.filename,
            "load_time_s": round(elapsed, 2),
            "grid_shape":  list(wag.shape),
        }
    except Exception as e:
        _state["processing"] = False
        log.error("Upload failed: %s", e)
        raise HTTPException(status_code=422, detail=str(e))


@app.post("/api/optimize")
def optimize(req: OptimizeRequest):
    _require_loaded()
    stopes, summary = _run_cutoff(req.cutoff_grade, req.z_start, req.pillar_blocks, req.economics)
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
    stopes_a, summary_a = _run_cutoff(req.cutoff_a, economics=req.economics_a)
    stopes_b, summary_b = _run_cutoff(req.cutoff_b, economics=req.economics_b)
    return {
        "scenario_a": {"cutoff": req.cutoff_a, "stopes": stopes_a, "summary": summary_a},
        "scenario_b": {"cutoff": req.cutoff_b, "stopes": stopes_b, "summary": summary_b},
    }


@app.get("/api/gold-price")
async def gold_price():
    """Proxy live gold spot price — avoids browser CORS restrictions."""
    sources = [
        # 1. metals-api.com
        ("https://api.metals.live/v1/spot/gold",
         lambda d: d[0]["gold"] if isinstance(d, list) and d else d.get("gold")),
        # 2. exchangerate.host — returns XAU per USD, invert to get USD per oz
        ("https://api.exchangerate.host/latest?base=USD&symbols=XAU",
         lambda d: 1 / d["rates"]["XAU"] if d.get("rates", {}).get("XAU") else None),
        # 3. forex-data-feed.swissquote.com — public JSON
        ("https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD",
         lambda d: float(d[0]["spreadProfilePrices"][0]["ask"]) if d else None),
    ]
    async with httpx.AsyncClient(timeout=5.0) as client:
        for url, parse in sources:
            try:
                r = await client.get(url)
                d = r.json()
                price = parse(d)
                if price and float(price) > 100:
                    return {"price": round(float(price), 2), "source": url}
            except Exception:
                continue
    return {"price": 3300, "source": "fallback"}


@app.get("/api/grade-tonnage")
def grade_tonnage(steps: int = 30):
    """
    Grade-tonnage curve: for each cutoff grade, return total mineable tonnes,
    average grade, and contained gold across all WAG stope positions.
    Used to visualise how cutoff choice affects resource size and grade.
    """
    _require_loaded()
    wag  = _state["wag_grid"]
    tg   = _state["tonnes_grid"]
    gg   = _state["gold_grid"]

    valid = wag > 0
    wag_vals = wag[valid]
    max_cog  = float(np.percentile(wag_vals, 99)) if len(wag_vals) else 20.0
    cutoffs  = np.linspace(0.0, max_cog, steps + 1)

    result = []
    for cog in cutoffs:
        mask  = wag >= float(cog)
        t     = float(tg[mask].sum())
        g     = float(gg[mask].sum())
        gold_oz = g / 31.1035
        result.append({
            "cutoff":    round(float(cog), 2),
            "tonnes_mt": round(t / 1e6, 3),
            "gold_moz":  round(gold_oz / 1e6, 4),
            "avg_grade": round(g / t if t > 0 else 0.0, 3),
            "positions": int(mask.sum()),
        })
    return {"data": result, "max_cog": round(max_cog, 2)}


@app.get("/api/blocks")
def get_blocks(min_grade: float = 0.0):
    """Raw block model data for ore-body overlay in the 3D viewer.
    Capped at MAX_BLOCKS points via random subsampling to keep the browser responsive."""
    MAX_BLOCKS = 200_000
    _require_loaded()
    g  = _state["grade_grid"]
    xc = _state["x_coords"]
    yc = _state["y_coords"]
    zc = _state["z_coords"]

    xi, yi, zi = np.where(g >= min_grade)

    total = len(xi)
    if total > MAX_BLOCKS:
        rng = np.random.default_rng(42)
        idx = rng.choice(total, MAX_BLOCKS, replace=False)
        xi, yi, zi = xi[idx], yi[idx], zi[idx]

    return {
        "x":        xc[xi].tolist(),
        "y":        yc[yi].tolist(),
        "z":        zc[zi].tolist(),
        "grade":    g[xi, yi, zi].tolist(),
        "count":    total,           # true total before subsampling
        "rendered": int(len(xi)),    # how many points actually sent
    }
