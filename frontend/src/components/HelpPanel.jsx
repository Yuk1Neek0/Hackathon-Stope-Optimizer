import { useState } from 'react'

const GROUPS = [
  {
    items: [
      { id: 'intro',    title: 'Welcome to OreVista' },
      { id: 'workflow', title: 'Typical Workflow' },
    ],
  },
  {
    label: 'USING THE APP',
    items: [
      { id: 'viewer',    title: '3D Viewer Controls',     hint: 'rotate · pan · zoom · click' },
      { id: 'cutoff',   title: 'Cutoff Grade Methods',   hint: 'WAG / NSV filter' },
      { id: 'algorithm',title: 'Optimization Algorithm', hint: 'DP + Rust/Rayon' },
      { id: 'results',  title: 'Reading the Results',    hint: 'metrics · stope table · export' },
    ],
  },
  {
    label: 'PARAMETERS',
    items: [
      { id: 'params',  title: 'Economic Parameters',   hint: '$50/t mining · 92% rec.' },
      { id: 'csv',     title: 'CSV Block Model Format' },
      { id: 'compare', title: 'Compare Scenarios',     hint: 'side-by-side cutoff runs' },
    ],
  },
  {
    label: 'BACKGROUND',
    items: [
      { id: 'mining',   title: 'Mining Background',    hint: 'stopes · cutoff · NSR' },
      { id: 'tech',     title: 'Technology Stack',     hint: 'React · FastAPI · Rust' },
      { id: 'perf',     title: 'Performance Journey',  hint: 'v1 18s → v6 88ms' },
      { id: 'about',    title: 'About OreVista' },
    ],
  },
]

const CONTENT = {
  intro: {
    title: 'Welcome to OreVista',
    body: (
      <>
        <p>OreVista is a <strong>3D stope shape optimizer</strong> for underground gold mining. Given a block model (a 3D grid of ore grades and densities), it finds the best rectangular stope positions that maximise gold recovery above a cutoff grade.</p>

        <h4 style={{ marginTop: 16 }}>Hackathon Spec</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Stope Length (X)</td><td>20 m — 4 blocks</td></tr>
            <tr><td>Stope Thickness (Y)</td><td>5 m — 1 block</td></tr>
            <tr><td>Stope Height (Z)</td><td>30 m — 6 blocks</td></tr>
            <tr><td>Block size</td><td>5 × 5 × 5 m</td></tr>
            <tr><td>Minimum cutoff grade</td><td>10 g/t Au (WAG)</td></tr>
            <tr><td>Pillar constraint</td><td>Non-overlapping stopes only</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 16 }}>What the optimizer solves</h4>
        <p>Given up to ~370,000 candidate stope positions across a large block model, find the subset with maximum total gold value such that no two stopes overlap — in under 100 ms.</p>

        <div className="help-callout help-tip" style={{ marginTop: 12 }}>
          <strong>Key insight:</strong> The non-overlapping constraint reduces to a classic 1D weighted interval scheduling problem on each (Z-level × Y-strip), solvable in O(N) by dynamic programming.
        </div>
      </>
    ),
  },

  workflow: {
    title: 'Typical Workflow',
    body: (
      <ol className="help-steps">
        {[
          ['Load block model', 'Click ↑ Upload CSV in the top bar. The hackathon dataset loads automatically on startup.'],
          ['Set cutoff grade', 'Use the WAG Mode slider (default 10 g/t). This is the official Part 1 method.'],
          ['Adjust economics', 'Expand Economic Parameters in the sidebar. Live gold price is auto-fetched from a public API.'],
          ['Run optimization', 'Click ▶ Run Optimization. The Rust engine returns results in under 100 ms.'],
          ['Explore 3D view', 'Rotate, pan, and zoom. Click any stope for grade, tonnage, and NSR details.'],
          ['Compare scenarios', 'Switch to the Compare tab. Run two cutoff grades side-by-side to see the trade-off.'],
          ['Check Grade–Tonnage', 'The GT Curve tab shows how tonnes and grade respond across all cutoff values.'],
          ['Export', 'Use ↓ DXF (inside the 3D viewer) for CAD, or ↓ Export CSV in the report table.'],
        ].map(([title, desc], i) => (
          <li key={i}>
            <span className="step-num">{i + 1}</span>
            <div><strong>{title}</strong><br />{desc}</div>
          </li>
        ))}
      </ol>
    ),
  },

  viewer: {
    title: '3D Viewer Controls',
    body: (
      <>
        <table className="help-table">
          <thead><tr><th>Action</th><th>Control</th></tr></thead>
          <tbody>
            <tr><td>Rotate view</td><td>Left-drag</td></tr>
            <tr><td>Pan</td><td>Right-drag</td></tr>
            <tr><td>Zoom</td><td>Scroll wheel</td></tr>
            <tr><td>Select stope</td><td>Left-click</td></tr>
            <tr><td>Snip / filter area</td><td>✂ Snip → drag rectangle over 3D view</td></tr>
            <tr><td>Screenshot full view</td><td>Screenshot button (top-right)</td></tr>
            <tr><td>Screenshot crop</td><td>✂ Crop → drag selection rectangle</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Camera presets</h4>
        <table className="help-table">
          <tbody>
            <tr><td><kbd>3D</kbd></td><td>Free perspective view</td></tr>
            <tr><td><kbd>Long Section</kbd></td><td>Looking north — X vs Z cross-section</td></tr>
            <tr><td><kbd>Plan View</kbd></td><td>Looking down — X–Y plan</td></tr>
            <tr><td><kbd>Cross Section</kbd></td><td>Looking east — Y vs Z section</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Overlay toggles</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Stopes</td><td>Show/hide optimized stope boxes</td></tr>
            <tr><td>Ore Body</td><td>Show/hide background ore grade heatmap</td></tr>
            <tr><td>DXF</td><td>Show/hide uploaded DXF constraint geometry</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Coordinate system</h4>
        <table className="help-table">
          <thead><tr><th>Mining convention</th><th>3D viewer axis</th></tr></thead>
          <tbody>
            <tr><td>Easting (X)</td><td>X →</td></tr>
            <tr><td>Northing (Y)</td><td>Z (horizontal depth)</td></tr>
            <tr><td>Elevation / RL (Z)</td><td>Y ↑</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  cutoff: {
    title: 'Cutoff Grade Methods',
    body: (
      <>
        <h4>WAG Mode (default — official hackathon method)</h4>
        <p>Weighted Average Grade weighted by density across all blocks in the 4×1×6 stope window:</p>
        <pre className="help-code">WAG = Σ(density_i × grade_i) / Σ(density_i)</pre>
        <p>A stope is included if <code>WAG ≥ cutoff_grade</code>. Density-weighting ensures that dense, low-grade zones don't inflate lighter high-grade pockets.</p>

        <h4 style={{ marginTop: 16 }}>NSV Filter (economic method)</h4>
        <p>Net Smelter Value — removes stopes with negative value after all costs:</p>
        <pre className="help-code">{`recovered_oz = contained_oz × recovery% × (1 − dilution%)
NSV  = recovered_oz × gold_price × (1 − royalty%)
     − (mining + processing + G&A + capex) × tonnes
     − refining_cost × recovered_oz`}</pre>
        <p>A stope with <code>NSV &lt; 0</code> costs more to mine than it earns — it is excluded.</p>

        <h4 style={{ marginTop: 16 }}>Lane's Theory breakeven grade</h4>
        <p>The theoretical minimum economic cutoff grade given the cost structure:</p>
        <pre className="help-code">{`Breakeven cutoff = (total_cost_per_tonne)
                 / (gold_price × recovery × (1 − royalty)
                    × (1 − dilution) × density × block_vol)`}</pre>

        <div className="help-callout help-tip" style={{ marginTop: 12 }}>
          <strong>Hackathon submission:</strong> Use WAG mode at 10 g/t. NSV mode is shown for sensitivity analysis and real-world applicability.
        </div>
      </>
    ),
  },

  algorithm: {
    title: 'Optimization Algorithm',
    body: (
      <>
        <div className="help-pipeline">
          {[
            ['Stage 0', 'CSV parse — Polars reads block model, builds 3D grade + density grids (NX × NY × NZ)'],
            ['Stage 1', '3D sliding-window prefix sums — precompute WAG, gold oz, and tonnes for every possible 4×1×6 stope position simultaneously using Rust/Rayon parallel prefix scan'],
            ['Stage 2', 'Z-offset search — evaluate 6 candidate Z alignments (0–25 m), pick the offset maximising total gold above cutoff'],
            ['Stage 3', '1D dynamic programming per (Z-level × Y-strip) — finds optimal non-overlapping stope placement in O(N_x) per strip, all strips in parallel'],
          ].map(([label, desc], i, arr) => (
            <div key={label}>
              <div className="pipe-stage"><span className="pipe-label">{label}</span><span className="pipe-desc">{desc}</span></div>
              {i < arr.length - 1 && <div className="pipe-arrow">↓</div>}
            </div>
          ))}
        </div>

        <h4 style={{ marginTop: 16 }}>DP recurrence</h4>
        <p>For each Y-strip at a fixed Z-level, stopes are sorted left-to-right along X. Let <code>value[i]</code> = gold value of the i-th stope:</p>
        <pre className="help-code">{`dp[i] = max(
  dp[i-1],                    // skip stope i
  value[i] + dp[i - stride]  // take stope i (stride = stope_length)
)`}</pre>
        <p>This enforces non-overlap: stope <em>i</em> and the previous taken stope cannot share any X-blocks.</p>

        <h4 style={{ marginTop: 16 }}>Why not brute force?</h4>
        <p>A 300-block deposit has ~300 candidate positions per strip × ~22,500 strips = ~6.75M combinations. Brute force exponential. DP reduces this to <strong>O(N_x) per strip</strong> — linear in deposit length.</p>

        <h4 style={{ marginTop: 16 }}>Prefix sum trick</h4>
        <p>Naively computing the WAG of every 4×1×6 window is O(N³ × stope_volume). 3D prefix sums reduce each query to <strong>O(1)</strong> — the entire grid is precomputed once in Stage 1 and cached to disk.</p>
      </>
    ),
  },

  results: {
    title: 'Reading the Results',
    body: (
      <>
        <h4>Summary metric grid</h4>
        <table className="help-table">
          <thead><tr><th>Metric</th><th>Definition</th></tr></thead>
          <tbody>
            <tr><td>Stopes</td><td>Total number of non-overlapping stopes selected</td></tr>
            <tr><td>Ore Tonnes</td><td>Σ(stope tonnage) including dilution</td></tr>
            <tr><td>Head Grade</td><td>Weighted average grade of all selected stopes (g/t)</td></tr>
            <tr><td>Contained Au</td><td>Σ(grade × density × volume) — in-situ gold</td></tr>
            <tr><td>Recovered Au</td><td>Contained Au × recovery% × (1 − dilution%)</td></tr>
            <tr><td>Total NSR</td><td>Σ Net Smelter Return across all stopes ($)</td></tr>
            <tr><td>Total Mined</td><td>Total rock moved including waste dilution</td></tr>
            <tr><td>Dilution</td><td>Waste as % of total mined tonnes</td></tr>
            <tr><td>Avg NSR / stope</td><td>Total NSR ÷ number of stopes</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Stope table</h4>
        <p>Click <strong>View All Stopes ↗</strong> to open the full table. Columns include:</p>
        <ul style={{ marginTop: 6 }}>
          <li>Stope ID, centroid coordinates (X, Y, Z)</li>
          <li>WAG (g/t), contained gold (oz), recovered gold (oz)</li>
          <li>Tonnage, NSR ($)</li>
        </ul>

        <h4 style={{ marginTop: 14 }}>Export options</h4>
        <table className="help-table">
          <tbody>
            <tr><td>↓ DXF</td><td>CAD-ready stope outlines (ezdxf) — open in AutoCAD / MicroStation</td></tr>
            <tr><td>↓ Export CSV</td><td>Full stope report — import into Excel or Datamine</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  params: {
    title: 'Economic Parameters',
    body: (
      <>
        <table className="help-table">
          <thead><tr><th>Parameter</th><th>Default</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>Gold Price</td><td>Live spot</td><td>Auto-fetched every 60 s from public API</td></tr>
            <tr><td>Royalty</td><td>3%</td><td>NSR royalty — government or streaming agreement</td></tr>
            <tr><td>Mining Cost</td><td>$50/t</td><td>Drill, blast, mucking, hauling to surface</td></tr>
            <tr><td>Processing Cost</td><td>$18/t</td><td>Crush, grind, CIL/CIP leach circuit</td></tr>
            <tr><td>Refining</td><td>$20/oz</td><td>Smelting doré bars + transport to refinery</td></tr>
            <tr><td>G&A Overhead</td><td>$5/t</td><td>General & administrative fixed costs</td></tr>
            <tr><td>Sustaining CapEx</td><td>$5/t</td><td>Underground development + equipment SUST</td></tr>
            <tr><td>Dilution</td><td>15%</td><td>Waste rock mixed in at stope walls</td></tr>
            <tr><td>Mining Recovery</td><td>90%</td><td>% of ore actually extracted from stope</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>How NSR is calculated</h4>
        <pre className="help-code">{`total_cost = (mining + processing + G&A + capex) × tonnes
           + refining × recovered_oz

revenue = recovered_oz × gold_price × (1 − royalty%)
NSR = revenue − total_cost`}</pre>

        <div className="help-callout help-tip" style={{ marginTop: 10 }}>
          <strong>Sensitivity:</strong> Gold price has the largest leverage — a 10% price move typically shifts the breakeven cutoff by 0.5–1.5 g/t.
        </div>
      </>
    ),
  },

  csv: {
    title: 'CSV Block Model Format',
    body: (
      <>
        <p>The app accepts standard block model CSVs as exported from Vulcan, Datamine, Leapfrog, or custom grids.</p>
        <pre className="help-code">{`Model Origin,4500,3600,-600
Cell Sizes,5,5,5
Number of Cells,300,60,200
IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY
1,4502.5,3602.5,-597.5,5,5,5,8.234,2.71
2,4502.5,3607.5,-597.5,5,5,5,3.112,2.69
...`}</pre>

        <h4 style={{ marginTop: 12 }}>Required columns</h4>
        <table className="help-table">
          <tbody>
            <tr><td><code>XC, YC, ZC</code></td><td>Block centroid coordinates (m)</td></tr>
            <tr><td><code>AU</code></td><td>Gold grade (g/t)</td></tr>
            <tr><td><code>DENSITY</code></td><td>Bulk density (t/m³)</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 12 }}>Parser behaviour</h4>
        <ul style={{ marginTop: 6 }}>
          <li>Header rows are optional — parser infers grid dimensions from XC/YC/ZC spacing</li>
          <li>Loaded with <strong>Polars</strong> — handles files up to ~500 MB in under 2 s</li>
          <li>Grid is cached as <code>.gridcache</code> binary after first load (~0.03 s on reload)</li>
          <li>Blocks with missing AU or DENSITY are treated as waste (grade = 0)</li>
        </ul>
      </>
    ),
  },

  compare: {
    title: 'Compare Scenarios',
    body: (
      <>
        <p>Runs the optimizer in parallel with two independent parameter sets and displays side-by-side results.</p>

        <h4 style={{ marginTop: 12 }}>Per-scenario controls</h4>
        <ul style={{ marginTop: 6 }}>
          <li><strong>Cutoff Grade</strong> — independent WAG threshold for each scenario</li>
          <li><strong>Z Level Start</strong> — manual override for Z-grid alignment offset (0–5 blocks)</li>
          <li><strong>Full economics</strong> — each scenario has independent mining cost, processing, royalty etc.</li>
          <li><strong>Gold price</strong> — shared from live feed (auto-synced)</li>
        </ul>

        <h4 style={{ marginTop: 14 }}>Result table columns</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Stopes</td><td>Count of selected stopes</td></tr>
            <tr><td>Ore Tonnes</td><td>Total mined tonnes</td></tr>
            <tr><td>Head Grade</td><td>Weighted average Au (g/t)</td></tr>
            <tr><td>Contained Au</td><td>In-situ gold (oz)</td></tr>
            <tr><td>Recovered Au</td><td>Saleable gold after losses</td></tr>
            <tr><td>Total NSR</td><td>Net Smelter Return ($)</td></tr>
            <tr><td>Δ</td><td>% difference Scenario B vs A</td></tr>
          </tbody>
        </table>

        <div className="help-callout help-tip" style={{ marginTop: 12 }}>
          <strong>Typical use:</strong> Scenario A = 10 g/t (high-grade selective) vs Scenario B = 3 g/t (bulk mining). Compare total NSR — bulk often wins on revenue but loses on grade and processing cost.
        </div>
      </>
    ),
  },

  mining: {
    title: 'Mining Background',
    body: (
      <>
        <h4>What is a stope?</h4>
        <p>A <strong>stope</strong> is an underground excavation from which ore has been extracted. In narrow-vein gold mining, stopes are typically long rectangular openings drilled and blasted along the ore zone. This optimizer uses fixed 20 × 5 × 30 m stopes.</p>

        <h4 style={{ marginTop: 14 }}>What is cutoff grade?</h4>
        <p>The minimum grade at which it is economically viable to mine a block. Below cutoff = waste (leave it in the ground). Above cutoff = ore (mine it).</p>
        <pre className="help-code">{`Breakeven cutoff ≈ total_cost / (price × recovery × conversion)
                 (in g/t Au)`}</pre>

        <h4 style={{ marginTop: 14 }}>What is NSR / NSV?</h4>
        <p><strong>Net Smelter Return (NSR)</strong> / <strong>Net Smelter Value (NSV)</strong> — the revenue from selling the metal after royalties and refining, minus all operating costs. It is the real economic value of mining a stope.</p>

        <h4 style={{ marginTop: 14 }}>What is dilution?</h4>
        <p>Waste rock that gets mixed with ore during blasting. At 15% dilution, for every 100 t of ore you also pull 15 t of waste — lowering the head grade and increasing processing cost.</p>
        <pre className="help-code">{`diluted_grade = in_situ_grade × (1 − dilution%)
diluted_tonnes = ore_tonnes / (1 − dilution%)`}</pre>

        <h4 style={{ marginTop: 14 }}>What is mining recovery?</h4>
        <p>The % of ore in the stope that is actually extracted. At 90% recovery, 10% is left behind as pillars, lost ore, or inaccessible pockets.</p>

        <h4 style={{ marginTop: 14 }}>What is WAG?</h4>
        <p><strong>Weighted Average Grade</strong> — the average gold grade of a stope, weighted by block density. Denser blocks have proportionally more mass, so they contribute more to the average.</p>
        <pre className="help-code">WAG = Σ(ρᵢ × gradeᵢ) / Σ(ρᵢ)</pre>
      </>
    ),
  },

  tech: {
    title: 'Technology Stack',
    body: (
      <>
        <table className="help-table">
          <thead><tr><th>Layer</th><th>Technology</th><th>Why</th></tr></thead>
          <tbody>
            <tr><td>Frontend</td><td>React 18 + Vite</td><td>Fast hot-reload dev, tiny production bundle</td></tr>
            <tr><td>3D rendering</td><td>Three.js / React Three Fiber</td><td>WebGL, instanced meshes for 100k+ blocks</td></tr>
            <tr><td>Backend API</td><td>FastAPI (Python 3.11)</td><td>Async, auto OpenAPI docs, fast startup</td></tr>
            <tr><td>CSV parsing</td><td>Polars</td><td>10× faster than Pandas on large files</td></tr>
            <tr><td>Core optimizer</td><td><strong>Rust + PyO3 + Rayon</strong></td><td>True multi-core, SIMD, zero GIL</td></tr>
            <tr><td>Fallback</td><td>NumPy + ThreadPoolExecutor</td><td>No Rust build needed on target machine</td></tr>
            <tr><td>DXF export</td><td>ezdxf</td><td>Industry-standard CAD format</td></tr>
            <tr><td>Portable runtime</td><td>Python 3.11 embeddable</td><td>No install required on end-user machine</td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Why Rust?</h4>
        <p>The hot loop — 3D prefix sums + 22,500 parallel DP strips — is memory-bound and embarrassingly parallel. Rust with Rayon gives:</p>
        <ul style={{ marginTop: 6 }}>
          <li>No Python GIL — true multi-core via OS threads</li>
          <li>f32 arrays → 2× SIMD throughput vs f64</li>
          <li>Custom integer serializer (<code>push_fixed</code> / <code>itoa</code>) — 300 ns → 15 ns per float</li>
          <li>Zero garbage collection pauses</li>
        </ul>

        <h4 style={{ marginTop: 14 }}>Why FastAPI + React (not a desktop app)?</h4>
        <p>A browser frontend means zero install friction for judges — any laptop with a browser works. The backend runs locally; nothing leaves the machine.</p>
      </>
    ),
  },

  perf: {
    title: 'Performance Journey',
    body: (
      <>
        <table className="help-table">
          <thead><tr><th>Version</th><th>Approach</th><th>XL Model time</th><th>Speedup</th></tr></thead>
          <tbody>
            <tr><td>v1</td><td>Serial Python loops</td><td>~18 s</td><td>1×</td></tr>
            <tr><td>v2</td><td>Python ThreadPoolExecutor</td><td>~7.5 s</td><td>2.4×</td></tr>
            <tr><td>v3</td><td>Rust DP (single-threaded)</td><td>~2.0 s</td><td>9×</td></tr>
            <tr><td>v4</td><td>Fused Rust — DP + metric compute in one pass</td><td>~1.2 s</td><td>15×</td></tr>
            <tr><td>v5</td><td>Custom int serializer (push_fixed / itoa)</td><td>~1.0 s</td><td>18×</td></tr>
            <tr><td><strong>v6</strong></td><td><strong>f32 grids + parallel JSON (Rayon)</strong></td><td><strong>~88 ms</strong></td><td><strong>~200×</strong></td></tr>
          </tbody>
        </table>

        <h4 style={{ marginTop: 14 }}>Biggest single wins</h4>
        <ul style={{ marginTop: 6 }}>
          <li><strong>f64 → f32</strong>: halved memory bandwidth, enabled 2× SIMD lane width — saved ~400 ms</li>
          <li><strong>Parallel JSON serialization</strong>: each Rayon thread builds its own string, merged at the end — eliminated the serialization bottleneck</li>
          <li><strong>Grid cache</strong>: prefix-sum result stored as binary <code>.gridcache</code> — second run loads in 0.03 s vs 1.6 s</li>
          <li><strong>Fused pass</strong>: DP + gold/tonne/NSR metrics computed in the same loop — halved memory reads</li>
        </ul>

        <h4 style={{ marginTop: 14 }}>XL model specs</h4>
        <table className="help-table">
          <tbody>
            <tr><td>Grid dimensions</td><td>85 × 152 × 86 blocks</td></tr>
            <tr><td>Total blocks</td><td>~1.1 M</td></tr>
            <tr><td>Candidate stopes evaluated</td><td>~370,000</td></tr>
            <tr><td>DP strips</td><td>~22,500</td></tr>
          </tbody>
        </table>
      </>
    ),
  },

  about: {
    title: 'About OreVista',
    body: (
      <>
        <p>OreVista was built for <strong>Hackathon 2026</strong> hosted by Laurentian University.</p>

        <h4 style={{ marginTop: 14 }}>Problem statement</h4>
        <p>Part 1: Given a gold block model CSV, find all stopes (20×5×30 m) with WAG ≥ 10 g/t, non-overlapping, maximising total recovered gold.</p>
        <p style={{ marginTop: 8 }}>Part 2 (extension): Apply full economic filtering (NSR), scenario comparison, and sensitivity analysis tools.</p>

        <h4 style={{ marginTop: 14 }}>Design philosophy</h4>
        <ul style={{ marginTop: 6 }}>
          <li><strong>Speed first</strong> — the optimizer must feel instant. 88 ms lets users iterate through dozens of cutoff grades in a single session.</li>
          <li><strong>Portable</strong> — runs from a USB drive on any Windows machine with no installation. Self-contained Python + Rust runtime bundled.</li>
          <li><strong>Transparent</strong> — every number shown has a defined formula. No black box.</li>
          <li><strong>Industry standard outputs</strong> — DXF for CAD, CSV for spreadsheet/Datamine import.</li>
        </ul>

        <h4 style={{ marginTop: 14 }}>Limitations / assumptions</h4>
        <ul style={{ marginTop: 6 }}>
          <li>Fixed stope geometry (20×5×30 m) — variable shapes not yet supported</li>
          <li>No geomechanical stability check (crown pillar, span rules)</li>
          <li>Single mining method (longhole open stoping assumed)</li>
          <li>Dilution is uniform across all stopes (no wall complexity model)</li>
          <li>Optimizes one ore zone at a time — multi-seam not yet handled</li>
        </ul>
      </>
    ),
  },
}

export default function HelpPanel({ initialSection = 'intro' }) {
  const [active, setActive] = useState(initialSection)
  const content = CONTENT[active]

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Left nav — VS Code style ── */}
      <div style={{
        width: 240, flexShrink: 0,
        background: '#1e1e1e',
        borderRight: '1px solid #2d2d2d',
        overflowY: 'auto',
        display: 'flex', flexDirection: 'column',
        paddingTop: 4, paddingBottom: 4,
      }}>
        {GROUPS.map((group, gi) => (
          <div key={gi}>
            {gi > 0 && <div style={{ height: 1, background: '#2d2d2d', margin: '4px 0' }} />}
            {group.label && (
              <div style={{ fontSize: '0.6rem', color: '#5a5a5a', fontWeight: 700, letterSpacing: '0.08em', padding: '6px 20px 2px' }}>
                {group.label}
              </div>
            )}
            {group.items.map(({ id, title, hint }) => (
              <button
                key={id}
                onClick={() => setActive(id)}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
                  width: '100%', padding: '7px 20px',
                  background: active === id ? '#094771' : 'transparent',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                  borderLeft: `3px solid ${active === id ? '#007acc' : 'transparent'}`,
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => { if (active !== id) e.currentTarget.style.background = '#2a2d2e' }}
                onMouseLeave={e => { if (active !== id) e.currentTarget.style.background = 'transparent' }}
              >
                <span style={{ fontSize: '0.82rem', color: active === id ? '#ffffff' : '#cccccc', fontWeight: active === id ? 600 : 400 }}>
                  {title}
                </span>
                {hint && (
                  <span style={{ fontSize: '0.65rem', color: '#6b7280', marginTop: 1 }}>{hint}</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* ── Right content ── */}
      <div style={{
        flex: 1, overflowY: 'auto',
        background: '#252526',
        padding: '24px 28px',
      }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#e5e7eb', marginBottom: 16, fontFamily: 'Inter' }}>
          {content.title}
        </h2>
        <div className="help-body">
          {content.body}
        </div>
      </div>

    </div>
  )
}
