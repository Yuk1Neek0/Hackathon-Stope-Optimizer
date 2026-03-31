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
import threading
from contextlib import asynccontextmanager
from datetime import datetime

import httpx
import psutil
from pathlib import Path
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, ORJSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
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
    "perf_history":      [],      # list of optimization run records (last 100)
    "cpu_cores":         [],      # latest per-core CPU % from background sampler
    "cpu_total":         0.0,     # latest overall CPU %
}

# ---------------------------------------------------------------------------
# Background CPU sampler — updates _state every 500 ms (non-blocking reads)
# ---------------------------------------------------------------------------
def _cpu_sampler():
    # First call seeds the baseline; subsequent calls are non-blocking.
    psutil.cpu_percent(percpu=True)
    while True:
        time.sleep(0.5)
        cores = psutil.cpu_percent(percpu=True)
        _state["cpu_cores"] = cores
        _state["cpu_total"] = round(sum(cores) / len(cores) if cores else 0.0, 1)

_sampler_thread = threading.Thread(target=_cpu_sampler, daemon=True, name="cpu-sampler")
_sampler_thread.start()

_here = os.path.dirname(__file__)
_default_csv = os.path.join(_here, "data", "Hackathon 2026 - Block Model.csv")
if not os.path.exists(_default_csv):  # local dev: data/ is one level up from backend/
    _default_csv = os.path.join(_here, "..", "data", "Hackathon 2026 - Block Model.csv")
CSV_PATH = os.environ.get("BLOCK_MODEL_CSV", _default_csv)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load and pre-compute on startup so every request is fast."""
    if not os.path.exists(CSV_PATH):
        log.warning("Default CSV not found at %s — starting without model. Use /api/upload to load one.", CSV_PATH)
        yield
        return

    log.info("Loading block model from: %s", CSV_PATH)
    t0 = time.perf_counter()

    grade, density, xc, yc, zc          = blk.load_block_model(CSV_PATH)
    wag, tonnes, gold, waste, avg_den   = opt.precompute_cached(grade, density, CSV_PATH)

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


app = FastAPI(title="OreVista API", version="1.0.0", lifespan=lifespan,
              default_response_class=ORJSONResponse)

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
    cutoff_a:    float          = Field(default=3.0,  ge=0.0)
    cutoff_b:    float          = Field(default=1.5,  ge=0.0)
    z_start_a:   int | None     = Field(default=None, ge=0, le=5)
    z_start_b:   int | None     = Field(default=None, ge=0, le=5)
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
                economics: "EconomicParams | None" = None,
                record_history: bool = True) -> tuple[list[dict], dict]:
    t0 = time.perf_counter()
    econ = economics or EconomicParams()

    steps: dict = {}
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
        _timing=steps,
    )

    ts = time.perf_counter()
    summary = rep.generate_summary(stopes, z_used)
    steps["summary_ms"] = round((time.perf_counter() - ts) * 1000, 1)

    runtime_ms = round((time.perf_counter() - t0) * 1000, 1)
    summary["runtime_ms"] = runtime_ms

    if record_history:
        history = _state["perf_history"]
        history.append({
            "id":          len(history) + 1,
            "timestamp":   datetime.now().isoformat(timespec='seconds'),
            "mode":        "rust" if opt.get_rust_active() else "python",
            "cutoff":      cutoff,
            "stope_count": len(stopes),
            "runtime_ms":  runtime_ms,
            "threads":     os.cpu_count() or 4,
            "steps":       steps,
        })
        if len(history) > 100:
            _state["perf_history"] = history[-100:]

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


@app.get("/api/available-models")
def available_models():
    """List CSV files in the data directory that can be server-side preloaded."""
    data_dir = os.path.join(os.path.dirname(__file__), "..", "data")
    files = []
    for name in sorted(os.listdir(data_dir)):
        if name.lower().endswith(".csv") and not name.startswith("gen_"):
            path = os.path.join(data_dir, name)
            size_mb = round(os.path.getsize(path) / 1e6, 1)
            files.append({"filename": name, "size_mb": size_mb})
    return {"models": files}


@app.post("/api/preload")
async def preload_model(payload: dict):
    """Load a CSV by filename from the server-side data directory (no upload needed)."""
    filename = payload.get("filename", "")
    if not filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only CSV files are supported.")
    data_dir = os.path.join(os.path.dirname(__file__), "..", "data")
    path = os.path.realpath(os.path.join(data_dir, filename))
    # Security: ensure the resolved path is inside data_dir
    if not path.startswith(os.path.realpath(data_dir)):
        raise HTTPException(400, "Invalid filename.")
    if not os.path.isfile(path):
        raise HTTPException(404, f"File not found: {filename}")

    _state["loaded"]     = False
    _state["processing"] = True
    _state["filename"]   = filename

    try:
        t0 = time.perf_counter()
        grade, density, xc, yc, zc = blk.load_block_model(path)
        wag, tonnes, gold, waste, avg_den = opt.precompute_cached(grade, density, path)
        elapsed = time.perf_counter() - t0
        log.info("Preloaded '%s' in %.2fs — grid %s", filename, elapsed, wag.shape)

        _state.update({
            "loaded":           True,
            "processing":       False,
            "filename":         filename,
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
        return {"ok": True, "filename": filename, "load_time_s": round(elapsed, 2),
                "grid_shape": list(wag.shape)}
    except Exception as e:
        _state["processing"] = False
        log.error("Preload failed: %s", e)
        raise HTTPException(422, str(e))


@app.post("/api/upload")
async def upload_block_model(file: UploadFile = File(...)):
    """
    Accept a CSV block model upload, rebuild all grids, and replace _state.
    Saves the file to disk so the binary grid cache can be reused on reload.
    The file must contain columns: XC, YC, ZC, AU, DENSITY.
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")

    _state["loaded"]     = False
    _state["processing"] = True
    _state["filename"]   = file.filename

    try:
        data = await file.read()

        # Save to root data/ — same directory that /api/preload and /api/available-models use
        _here = os.path.dirname(__file__)
        data_dir = os.path.join(_here, "..", "data")
        os.makedirs(data_dir, exist_ok=True)
        saved_path = os.path.join(data_dir, file.filename)
        with open(saved_path, "wb") as fh:
            fh.write(data)
        log.info("Saved uploaded CSV to %s (%d bytes)", saved_path, len(data))

        import asyncio
        loop = asyncio.get_event_loop()

        def _process():
            t0 = time.perf_counter()
            grade, density, xc, yc, zc = blk.load_block_model(saved_path)
            wag, tonnes, gold, waste, avg_den = opt.precompute_cached(grade, density, saved_path)
            return grade, density, xc, yc, zc, wag, tonnes, gold, waste, avg_den, time.perf_counter() - t0

        grade, density, xc, yc, zc, wag, tonnes, gold, waste, avg_den, elapsed = \
            await loop.run_in_executor(None, _process)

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

    # ── Rust fast path: DP + metrics + JSON serialisation all in Rust ────────
    # At 148 k stopes this saves ~1000 ms vs Python dict building + orjson.
    if opt.get_rust_active():
        t0 = time.perf_counter()
        json_bytes, z_used, count, steps = opt.extract_stopes_fast(
            _state["wag_grid"], _state["tonnes_grid"], _state["gold_grid"],
            _state["waste_grid"], _state["avg_density_grid"],
            _state["x_coords"], _state["y_coords"], _state["z_coords"],
            req.cutoff_grade,
            z_start      = req.z_start,
            pillar_blocks= req.pillar_blocks,
            economics    = req.economics.model_dump(),
        )
        runtime_ms = round((time.perf_counter() - t0) * 1000, 1)
        log.info("cutoff=%.1f z_start=%d pillar=%d → %d stopes in %s ms (Rust fast path)",
                 req.cutoff_grade, z_used, req.pillar_blocks, count, runtime_ms)
        history = _state["perf_history"]
        history.append({
            "id":          len(history) + 1,
            "timestamp":   datetime.now().isoformat(timespec='seconds'),
            "mode":        "rust",
            "cutoff":      req.cutoff_grade,
            "stope_count": count,
            "runtime_ms":  runtime_ms,
            "threads":     os.cpu_count() or 4,
            "steps":       steps,
        })
        if len(history) > 100:
            _state["perf_history"] = history[-100:]
        return Response(content=json_bytes, media_type="application/json")

    # ── Python fallback ───────────────────────────────────────────────────────
    stopes, summary = _run_cutoff(req.cutoff_grade, req.z_start, req.pillar_blocks, req.economics)
    log.info("cutoff=%.1f z_start=%s pillar=%d → %d stopes in %s ms",
             req.cutoff_grade, summary["z_start_index"], req.pillar_blocks,
             len(stopes), summary["runtime_ms"])
    return {"stopes": stopes, "summary": summary}


@app.post("/api/upload/dxf")
async def upload_dxf(file: UploadFile = File(...)):
    """Accept a DXF file, save it, parse stope geometry, and return for 3D visualisation."""
    if not file.filename.lower().endswith(".dxf"):
        raise HTTPException(400, "Only .dxf files are accepted")
    data = await file.read()
    out_dir = os.path.join(os.path.dirname(__file__), "..", "data", "dxf")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, file.filename)
    with open(out_path, "wb") as fh:
        fh.write(data)
    log.info("DXF uploaded: %s (%d bytes)", file.filename, len(data))

    # Parse stope geometry for immediate 3D visualisation
    try:
        import dxf_to_csv as dxf_parser
        stopes = dxf_parser.parse_dxf_stopes(out_path)
        log.info("DXF parsed: %d stopes extracted", len(stopes))
    except Exception as e:
        log.warning("DXF parse failed: %s", e)
        stopes = []

    return {"filename": file.filename, "size_bytes": len(data), "stopes": stopes}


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
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=2) as ex:
        fa = ex.submit(_run_cutoff, req.cutoff_a, req.z_start_a, 0, req.economics_a)
        fb = ex.submit(_run_cutoff, req.cutoff_b, req.z_start_b, 0, req.economics_b)
        stopes_a, summary_a = fa.result()
        stopes_b, summary_b = fb.result()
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


class PerformanceToggleRequest(BaseModel):
    enabled: bool

@app.get("/api/performance")
def get_performance():
    """Return current acceleration mode, CPU info, and run history."""
    return {
        "rust_available": opt._RUST,
        "rust_enabled":   opt._use_rust,
        "rust_active":    opt.get_rust_active(),
        "cpu_count":      os.cpu_count() or 4,
        "history":        _state["perf_history"],
    }

@app.post("/api/performance/toggle")
def toggle_performance(req: PerformanceToggleRequest):
    """Enable or disable the Rust accelerator without restarting."""
    opt.set_rust_mode(req.enabled)
    mode = "rust" if opt.get_rust_active() else "python"
    log.info("Performance toggle → %s (requested=%s)", mode, req.enabled)
    return {
        "rust_active": opt.get_rust_active(),
        "mode":        mode,
    }

@app.get("/api/performance/cpu")
def get_cpu():
    """Real-time per-core CPU usage from the background 500ms sampler."""
    # Try to get CPU brand string
    try:
        import platform
        cpu_name = platform.processor() or "Unknown CPU"
        # On Linux (Railway), platform.processor() is often empty — try cpuinfo
        if not cpu_name or cpu_name == "Unknown CPU":
            try:
                with open("/proc/cpuinfo") as f:
                    for line in f:
                        if "model name" in line:
                            cpu_name = line.split(":")[1].strip()
                            break
            except Exception:
                pass
    except Exception:
        cpu_name = "Unknown CPU"

    return {
        "cores":    _state["cpu_cores"],
        "total":    _state["cpu_total"],
        "count":    len(_state["cpu_cores"]) or (os.cpu_count() or 1),
        "cpu_name": cpu_name,
    }


@app.get("/api/blocks/bounds")
def get_blocks_bounds(min_grade: float = 0.0):
    """Return only world bounds + counts (tiny JSON, used for camera setup)."""
    _require_loaded()
    g  = _state["grade_grid"]
    xc = _state["x_coords"]
    yc = _state["y_coords"]
    zc = _state["z_coords"]
    xi, yi, zi = np.where(g >= min_grade)
    total = len(xi)
    if total > 0:
        return {
            "count": total,
            "x_min": float(xc[xi].min()), "x_max": float(xc[xi].max()),
            "y_min": float(yc[yi].min()), "y_max": float(yc[yi].max()),
            "z_min": float(zc[zi].min()), "z_max": float(zc[zi].max()),
        }
    return {"count": 0, "x_min": 0.0, "x_max": 0.0, "y_min": 0.0, "y_max": 0.0, "z_min": 0.0, "z_max": 0.0}


@app.get("/api/blocks")
def get_blocks(min_grade: float = 0.0):
    """Raw block model data as packed binary Float32 for the 3D viewer.
    Returns an octet-stream: [n(int32)] [x×n] [y×n] [z×n] [grade×n] all float32.
    Capped at MAX_BLOCKS points via random subsampling."""
    MAX_BLOCKS = 50_000   # 50k × 4 floats × 4 bytes = 800 KB vs ~15 MB JSON
    _require_loaded()
    g  = _state["grade_grid"]
    xc = _state["x_coords"]
    yc = _state["y_coords"]
    zc = _state["z_coords"]

    xi, yi, zi = np.where(g >= min_grade)
    total = int(len(xi))

    if total > MAX_BLOCKS:
        rng = np.random.default_rng(42)
        idx = rng.choice(total, MAX_BLOCKS, replace=False)
        xi, yi, zi = xi[idx], yi[idx], zi[idx]

    n = len(xi)
    # Pack as binary: header (3× int32: total, rendered, reserved) + 4 float32 arrays
    header = np.array([total, n, 0], dtype=np.int32)
    payload = np.concatenate([
        header.view(np.uint8),
        xc[xi].astype(np.float32).view(np.uint8),
        yc[yi].astype(np.float32).view(np.uint8),
        zc[zi].astype(np.float32).view(np.uint8),
        g[xi, yi, zi].astype(np.float32).view(np.uint8),
    ])
    return Response(content=payload.tobytes(), media_type="application/octet-stream")


# ---------------------------------------------------------------------------
# Serve built React frontend — MUST be registered AFTER all /api/* routes
# ---------------------------------------------------------------------------
_FRONTEND_DIST = Path(__file__).parent / "frontend" / "dist"
if _FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_DIST / "assets")), name="assets")

    @app.get("/", include_in_schema=False)
    async def serve_root():
        return FileResponse(str(_FRONTEND_DIST / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        return FileResponse(str(_FRONTEND_DIST / "index.html"))
