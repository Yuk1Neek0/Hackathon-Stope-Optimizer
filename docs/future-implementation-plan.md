# OreVista — Future Implementation Plan

**Author:** OreVista Development Team  
**Reference:** AMS Stope Shape Optimiser v5.02 Reference Manual (Alford Mining Systems)  
**Industry Advisor:** L.VV. (Vale, Senior Mine Planning Engineer)  
**Date:** April 2026

---

## 1. Background and Context

OreVista was built for Hackathon 2026 as a proof-of-concept stope shape optimiser. The current version
implements a **fixed-geometry 3D sliding window + 1D dynamic programming** approach on a regular block
model, achieving ~88 ms runtime for the hackathon dataset — roughly 200× faster than the baseline Python
implementation.

The dominant commercial product in this space is the **AMS Stope Shape Optimiser (SSO)**, licensed
through Datamine, Deswik, Maptek, Hexagon, Geovia, and RPM Global. It has been the industry standard
for approximately 20 years. Its primary optimization method is the **Slice Method**.

The industry advisor confirmed:
> *"Currently SSO is virtually the only product in this space. If a new product can be polished to compete
> with it, there is a genuine commercial opportunity."*

A single SSO scenario run can take **hours**. Engineers commonly set up scenarios overnight and review
results in the morning. OreVista's speed advantage is its most significant differentiator.

---

## 2. How the AMS Slice Method Works (Reference Summary)

Understanding SSO's approach is essential before deciding where to extend OreVista.

### 2.1 Core Concept

The Slice Method generates optimised stope shapes from a block model by:

1. **Seed-Slice Generation** — Thin slices are swept through the mineralised zone in the transverse
   direction (perpendicular to strike). Each slice is evaluated against the block model.

2. **Seed-Shape Aggregation** — All possible combinations of seed-slices that satisfy stope/pillar
   width constraints and cutoff grade are evaluated. The aggregation maximising recovered value is
   selected as the "seed-shape".

3. **Stope-Shape Annealing** — The seed-shape corners are iteratively adjusted (annealed) to
   progressively improve stope value. Thousands of wireframe evaluations may be run. This is the
   computationally expensive step — hence SSO's multi-hour runtimes.

4. **Dilution Application** — A wall skin dilution is applied to the annealed shape. If the diluted
   head grade falls below cutoff, the stope is discarded.

### 2.2 Key Parameters SSO Exposes (that OreVista Currently Lacks)

| Parameter | SSO Capability | OreVista Current |
|-----------|---------------|-----------------|
| Stope height | Variable per level, irregular sublevels | Fixed 30 m |
| Stope length | Fixed or variable | Fixed 20 m |
| Stope width | Min/max bounds, optimizer decides | Fixed 5 m |
| Pillar width | Minimum separation enforced | None |
| Dip angle | Full dip/strike control, wall angle constraints | Partial (in progress) |
| Strike angle | Min/max range, max change per section | Not implemented |
| Dilution skin | ELOS-style wall skin, variable per wall | Fixed 15% uniform |
| Framework orientation | Vertical XZ, YZ, Horizontal XY, Transverse, Rotated | Vertical only |
| Geological risk | Confidence levels from conditional simulation | Not implemented |
| Geotechnical controls | Crown pillar, span limits, rock mass rating | Not implemented |
| Multiple lodes | Single run, spatially varying parameters | Single ore body |
| Output | Wireframe DXF/CAD, mined-out model, tube geometry | DXF + CSV |

### 2.3 What SSO Cannot Do (OreVista's Opportunity)

- **Speed**: SSO annealing is inherently slow (hours per scenario). OreVista's DP approach is
  milliseconds. This enables real-time interactive exploration.
- **Modern UI**: SSO runs inside 20-year-old CAD platforms (Datamine, Deswik). OreVista has a
  browser-based 3D interface accessible from any machine.
- **Accessibility**: SSO requires expensive per-seat licenses on specific platforms. OreVista can
  be distributed freely on a USB stick.
- **Batch scenario comparison**: OreVista already has side-by-side scenario comparison. SSO
  requires manual scenario management.

---

## 3. Current OreVista Capabilities (Baseline)

| Feature | Status |
|---------|--------|
| Block model CSV import (XC, YC, ZC, AU, DENSITY) | ✅ Done |
| 3D prefix-sum precomputation (Rust/Rayon) | ✅ Done |
| Z-offset search — best elevation alignment | ✅ Done |
| 1D dynamic programming per strip | ✅ Done |
| Fixed stope geometry (20×5×30 m) | ✅ Done |
| WAG cutoff grade filter | ✅ Done |
| NSR / economic cutoff mode | ✅ Done |
| Interactive 3D viewer (Three.js) | ✅ Done |
| Scenario A/B comparison | ✅ Done |
| Grade-tonnage sensitivity curve | ✅ Done |
| DXF + CSV export | ✅ Done |
| Offline USB portable deployment | ✅ Done |
| Stope dip angle | 🔄 In progress |
| Variable stope size | ❌ Not started |
| Pillar constraints | ❌ Not started |
| Variable dilution | ❌ Not started |

---

## 4. Proposed Implementation Roadmap

### Phase 1 — Variable Stope Geometry (Immediate Priority)

**Goal:** Allow the optimizer to find the best stope width within user-defined bounds, and allow
variable stope height per level — matching SSO's most-used configuration.

**Why this first:** The industry advisor stated this is the minimum requirement to make a meaningful
comparison against SSO results. It is the last missing parameter before a real evaluation is possible.

#### 4.1.1 Variable Stope Width (min/max bounds)

Currently the 1D DP uses a fixed window of `stope_l` blocks. The Rust `dp_strip_1d` function needs
to be extended to search over a range `[min_l, max_l]` and select the width that maximises recovered
gold above cutoff.

**Algorithm change (Rust):**
```
Current:  dp[i] = max(dp[i-1],  value[i..i+L]    + dp[i-L-pillar])
Proposed: dp[i] = max(dp[i-1],  max over w in [min_L..max_L](value[i..i+w] + dp[i-w-pillar]))
```

**Frontend parameters to add:**
- `Stope Width Min` (default 5 m → 1 block)
- `Stope Width Max` (default 20 m → 4 blocks)
- `Pillar Min` (default 5 m → 1 block)

**Impact:** No change to 3D viewer or backend API structure. Rust layer and parameter panel only.

#### 4.1.2 Variable Stope Height

Currently height is fixed at 30 m (6 blocks). Allow the optimizer to test multiple heights and pick
the best.

**Approach:** Run `dp_all_strips` for each candidate height in `[min_h, max_h]` stepped by block
size, then keep whichever height yields the most gold for each (Y, Z) position. This is
embarrassingly parallel — add an outer `par_iter` over candidate heights.

**Frontend parameters to add:**
- `Stope Height Min` (default 25 m)
- `Stope Height Max` (default 60 m)
- `Height Step` (fixed at block size, typically 5 m)

---

### Phase 2 — Geometry Constraints (Short Term)

**Goal:** Add the geometry constraints that determine whether a stope is practical to mine.

#### 4.2.1 Pillar Width Enforcement

The `dp_strip_1d` already has a `pillar` parameter in the Rust code. This just needs to be exposed
as a user-facing parameter in the frontend (currently hardcoded).

#### 4.2.2 Dip / Strike Angle Support

Partially implemented. Needs:
- Frontend parameter inputs for dip seed, dip min/max, strike range
- Correct 3D viewer rendering of tilted stope boxes
- DXF export with correct rotated geometry
- Rust precomputation update: grid slicing along dip direction instead of axis-aligned

**Note:** SSO uses a "Stope Control Surface" wireframe to define local dip at each position.
For OreVista v2, a single global dip/strike is sufficient. Per-block variable dip is a Phase 4 feature.

#### 4.2.3 Dilution Skin (Wall Dilution)

SSO's ELOS (Expected Linear Overbreak/Slough) model adds a dilution skin of variable width to
each stope wall. OreVista currently applies 15% uniform volumetric dilution.

**Proposed change:**
- Add `Hangingwall Dilution (m)` and `Footwall Dilution (m)` parameters
- Apply as a geometric expansion of the stope boundary before WAG recalculation
- This matches how SSO actually computes dilution (additive skin, not percentage)

---

### Phase 3 — Multi-Scenario and Reporting (Medium Term)

**Goal:** Enable engineers to run multiple scenarios efficiently and compare them — directly
addressing the "set up overnight, review in the morning" workflow.

#### 4.3.1 Batch Scenario Runner

Allow the user to define a parameter sweep (e.g. cutoff grades 5–15 g/t in 1 g/t steps) and run
all scenarios automatically, displaying a summary table. At 88 ms per run, 100 scenarios complete
in under 10 seconds.

#### 4.3.2 Enhanced Reporting

- Stope inventory table with all SSO-equivalent report codes (mass, grade, metal, NSR, dilution%)
- Summary by level/elevation
- CSV export matching Datamine column conventions so results can be imported into existing workflows
- PDF report generation

#### 4.3.3 Large Block Model Handling

The industry advisor noted real models can reach several GB. Current test maximum is ~500 MB.

**Proposed approach:**
- Stream CSV in chunks using Polars lazy evaluation (already using Polars — just switch to lazy mode)
- Cap point cloud rendering in 3D viewer (already done via sampling)
- Profile memory usage on 1 GB+ datasets

---

### Phase 4 — Advanced Features (Long Term)

These features would be required to seriously compete with SSO for professional mine planning use.

#### 4.4.1 Variable Geometry per Level

SSO supports different stope heights at different elevations (as shown in the Deswik screenshots —
levels of 35, 25, 35, 210, 280 m etc.). This reflects real mine infrastructure where sublevels are
spaced based on existing development.

**Approach:** Accept a user-supplied level table (elevation → height mapping) instead of a single
global height. The DP grid is resampled to honour these irregular level boundaries.

#### 4.4.2 Framework Orientation (Horizontal / Transverse)

SSO supports three framework orientations:
- **Vertical (XZ or YZ)** — current OreVista default, for sub-vertical tabular ore bodies
- **Horizontal (XY or YX)** — for flat-lying or sub-horizontal ore (e.g. sediment-hosted)
- **Transverse section** — for ore bodies viewed in cross-section perpendicular to strike

Implementing horizontal and transverse frameworks would extend OreVista to a wider range of
deposit types.

#### 4.4.3 Geological Risk / Confidence Levels

SSO v5 supports conditional simulation inputs — running the optimizer against multiple
geostatistical realizations of the orebody and reporting a confidence percentage for each stope.
This directly addresses the issue of drill hole data uncertainty.

This would require:
- Multiple block model realizations as input
- Running the optimizer across all realizations
- Reporting P10/P50/P90 gold estimates per stope

#### 4.4.4 Geotechnical Constraints

Currently no stability checks are performed. A real mine planner would add:
- **Crown pillar requirement** — minimum rock above each stope
- **Stope span limit** — maximum unsupported span based on rock mass rating (Q or RMR)
- **Undercut geometry** — trough undercut for drawpoint access

These are outside the scope of block model optimization but are required for mine design sign-off.

#### 4.4.5 Multiple Ore Lodes

SSO can process multiple parallel or sub-parallel ore lenses in a single run. OreVista currently
handles one contiguous ore body. Extension requires:
- Segmenting the block model by lode/domain field
- Running independent optimization per lode
- Enforcing inter-lode pillar constraints
- Merging results into a single output

---

## 5. Competitive Positioning Summary

| Capability | AMS SSO v5 | OreVista Current | OreVista Phase 1-2 Target |
|-----------|-----------|-----------------|--------------------------|
| Vertical tabular ore body | ✅ | ✅ | ✅ |
| Variable stope width | ✅ | ❌ | ✅ |
| Variable stope height | ✅ | ❌ | ✅ |
| Pillar constraints | ✅ | ❌ | ✅ |
| Dip/strike control | ✅ | Partial | ✅ |
| Dilution skin | ✅ | Basic | ✅ |
| Scenario comparison | Manual | ✅ Built-in | ✅ |
| Runtime (typical dataset) | Hours | 88 ms | <500 ms |
| UI | Legacy CAD | Modern browser | Modern browser |
| Portability | Platform license | USB / offline | USB / offline |
| Cost | Per-seat license | Free | Free |
| Horizontal ore bodies | ✅ | ❌ | ❌ (Phase 4) |
| Geological risk / simulation | ✅ | ❌ | ❌ (Phase 4) |
| Geotechnical constraints | ✅ | ❌ | ❌ (Phase 4) |
| Multiple lodes (single run) | ✅ | ❌ | ❌ (Phase 4) |

---

## 6. Recommended Next Step

**Implement variable stope width with min/max bounds and pillar spacing.**

This is a single Rust function change (`dp_strip_1d`), a small backend parameter change, and a
few new slider inputs in the frontend. It would immediately allow the tool to produce results
comparable to a basic SSO scenario, enabling the first real side-by-side comparison that the
industry advisor requested.

Estimated effort: 1–2 days.
