import { useState } from 'react'

const SECTIONS = [
  {
    id: 'intro',
    icon: '⛏',
    title: 'What is OreVista?',
    content: (
      <div>
        <p>OreVista is a <strong>3D stope shape optimizer</strong> for underground gold mining. Given a block model (a 3D grid of ore grades and densities), it finds the best rectangular stope positions that maximise gold recovery above a cutoff grade.</p>
        <div className="help-callout">
          <strong>Fixed stope geometry (Part 1 rules):</strong>
          <table className="help-table">
            <tbody>
              <tr><td>Length (Easting / X)</td><td>20 m → 4 blocks</td></tr>
              <tr><td>Thickness (Northing / Y)</td><td>5 m → 1 block</td></tr>
              <tr><td>Height (Elevation / Z)</td><td>30 m → 6 blocks</td></tr>
              <tr><td>Block size</td><td>5 × 5 × 5 m</td></tr>
              <tr><td>Min cutoff grade</td><td>10 g/t Au (WAG)</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    ),
  },
  {
    id: 'workflow',
    icon: '▶',
    title: 'Typical Workflow',
    content: (
      <div>
        <ol className="help-steps">
          <li>
            <span className="step-num">1</span>
            <div>
              <strong>Load a block model</strong><br />
              Click <kbd>↑ Upload CSV</kbd> in the top bar to upload your own CSV, or select a pre-loaded model from the server list. The default model loads automatically on startup.
            </div>
          </li>
          <li>
            <span className="step-num">2</span>
            <div>
              <strong>Set cutoff grade</strong><br />
              Use the <kbd>WAG Mode</kbd> slider in the left sidebar. For Part 1 the mandatory minimum is <strong>10 g/t</strong>. The slider ranges 0.5–20 g/t.
            </div>
          </li>
          <li>
            <span className="step-num">3</span>
            <div>
              <strong>Adjust economic parameters</strong> (optional)<br />
              Expand the Economic Parameters section. The live gold price is fetched automatically. Costs reflect 2026 industry benchmarks.
            </div>
          </li>
          <li>
            <span className="step-num">4</span>
            <div>
              <strong>Run Optimization</strong><br />
              Click <kbd>▶ Run Optimization</kbd>. Results appear in under a second. The top bar shows stope count and Total NSV.
            </div>
          </li>
          <li>
            <span className="step-num">5</span>
            <div>
              <strong>Explore results</strong><br />
              Switch between the 3D View, Report Table, Grade–Tonnage chart, and Compare Scenarios tabs. Click any stope in the 3D view to see its full details.
            </div>
          </li>
          <li>
            <span className="step-num">6</span>
            <div>
              <strong>Export</strong><br />
              Use <kbd>↓ DXF</kbd> to export stope outlines for CAD/mine planning software, or <kbd>↓ CSV</kbd> for a full tabular report.
            </div>
          </li>
        </ol>
      </div>
    ),
  },
  {
    id: 'cutoff',
    icon: '📊',
    title: 'Cutoff Methods',
    content: (
      <div>
        <h4>WAG Mode (default)</h4>
        <p>Weighted Average Grade — the harmonic mean grade of all blocks in the stope, weighted by density:</p>
        <pre className="help-code">WAG = Σ(density × grade) / Σ(density)</pre>
        <p>A stope is included if its WAG ≥ cutoff. This is the official Part 1 method.</p>

        <h4>NSV Filter</h4>
        <p>Net Smelter Value filter removes stopes with negative economic value after all costs. Effective gold content is adjusted for dilution and mining recovery:</p>
        <pre className="help-code">effective_oz = gold_oz × (1 − dilution) × mining_recovery
NSV = effective_oz × gold_price × (1 − royalty%)
    − (mining_cost + processing_cost + capex) × tonnes
    − refining_cost × effective_oz</pre>
        <p>When NSV filter is ON, the WAG cutoff is set to 0 (all positions evaluated) and only stopes with NSV &gt; 0 are kept.</p>

        <div className="help-callout help-tip">
          <strong>Tip:</strong> Use WAG mode for the hackathon submission. NSV filter is useful for sensitivity analysis and economic scenario planning.
        </div>
      </div>
    ),
  },
  {
    id: 'algorithm',
    icon: '⚙',
    title: 'Optimization Algorithm',
    content: (
      <div>
        <h4>Four-stage pipeline</h4>
        <div className="help-pipeline">
          <div className="pipe-stage"><span className="pipe-label">Stage 0</span><span className="pipe-desc">CSV parse → 3D grid (Polars)</span></div>
          <div className="pipe-arrow">↓</div>
          <div className="pipe-stage"><span className="pipe-label">Stage 1</span><span className="pipe-desc">4×1×6 sliding window sums → WAG / gold / tonnes grids</span></div>
          <div className="pipe-arrow">↓</div>
          <div className="pipe-stage"><span className="pipe-label">Stage 2</span><span className="pipe-desc">Z-offset search — pick best of 6 level alignments</span></div>
          <div className="pipe-arrow">↓</div>
          <div className="pipe-stage"><span className="pipe-label">Stage 3</span><span className="pipe-desc">1D DP per (level × Y-strip) → optimal non-overlapping stopes</span></div>
        </div>

        <h4>Why 1D DP?</h4>
        <p>Since stope thickness = 1 block in Y, stopes at different Y positions never overlap. Each Y-strip is independent. For each strip, the optimal non-overlapping selection along X is solved exactly with O(N) dynamic programming — globally optimal, not greedy.</p>

        <h4>Parallelism</h4>
        <p>The core computation runs in <strong>Rust via PyO3</strong> with <strong>Rayon</strong> parallel iterators — no GIL, true multi-core. ~1980 independent (level × strip) tasks run simultaneously on all available CPU cores.</p>
        <table className="help-table">
          <thead><tr><th>Approach</th><th>XL model (370K stopes)</th><th>Speedup</th></tr></thead>
          <tbody>
            <tr><td>Serial Python</td><td>~18 s</td><td>1×</td></tr>
            <tr><td>Python ThreadPool</td><td>~7.5 s</td><td>2.4×</td></tr>
            <tr><td>Rust + Rayon</td><td>~88 ms</td><td><strong>~200×</strong></td></tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'viewer',
    icon: '🧊',
    title: '3D Viewer Controls',
    content: (
      <div>
        <table className="help-table">
          <thead><tr><th>Action</th><th>Control</th></tr></thead>
          <tbody>
            <tr><td>Rotate view</td><td>Left-drag</td></tr>
            <tr><td>Pan</td><td>Right-drag</td></tr>
            <tr><td>Zoom</td><td>Scroll wheel</td></tr>
            <tr><td>Select stope</td><td>Click</td></tr>
            <tr><td>Deselect</td><td>Click empty space</td></tr>
          </tbody>
        </table>

        <h4>View modes</h4>
        <ul>
          <li><strong>Stopes</strong> — optimised stope outlines coloured by grade (green → red = low → high)</li>
          <li><strong>Ore Body</strong> — raw block model grade heatmap (up to 200K blocks sampled)</li>
          <li><strong>Both</strong> — stopes overlaid on ore body</li>
        </ul>

        <h4>Slice views</h4>
        <p>Use the <kbd>Long Section</kbd> / <kbd>Plan View</kbd> / <kbd>Cross Section</kbd> buttons to snap the camera to standard mining orthographic views.</p>

        <h4>Colour scale</h4>
        <p>The grade legend on the right shows min–max g/t Au. The "Min grade" filter above the viewer dims blocks below the threshold to reduce visual clutter.</p>

        <h4>Coordinate system</h4>
        <table className="help-table">
          <thead><tr><th>Mining</th><th>3D Viewer</th><th>Colour</th></tr></thead>
          <tbody>
            <tr><td>Easting (X)</td><td>X →</td><td style={{color:'#f66'}}>Red</td></tr>
            <tr><td>Northing (Y)</td><td>Z (horizontal)</td><td style={{color:'#88f'}}>Blue</td></tr>
            <tr><td>Elevation / RL (Z)</td><td>Y ↑</td><td style={{color:'#6f6'}}>Green</td></tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'params',
    icon: '💰',
    title: 'Economic Parameters',
    content: (
      <div>
        <table className="help-table">
          <thead><tr><th>Parameter</th><th>Default</th><th>Typical range</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>Gold Price</td><td>live spot</td><td>$4,000–$6,000/oz</td><td>Auto-fetched every 60s</td></tr>
            <tr><td>Royalty</td><td>3%</td><td>1–5% NSR</td><td>Government/streaming royalty</td></tr>
            <tr><td>Mining Cost</td><td>$50/t</td><td>$30–$80/t</td><td>Drill, blast, muck, haul</td></tr>
            <tr><td>Processing Cost</td><td>$18/t</td><td>$12–$25/t</td><td>Crush, grind, CIL/CIP leach</td></tr>
            <tr><td>Refining + Transport</td><td>$20/oz</td><td>$10–$35/oz</td><td>Smelting + doré transport</td></tr>
            <tr><td>G&A Overhead</td><td>$5/t</td><td>$3–$9/t</td><td>General & administrative</td></tr>
            <tr><td>Sustaining CapEx</td><td>$5/t</td><td>$3–$8/t</td><td>Development + equipment</td></tr>
            <tr><td>Dilution Factor</td><td>15%</td><td>10–35%</td><td>Waste mixed at stope walls</td></tr>
            <tr><td>Mining Recovery</td><td>90%</td><td>85–98%</td><td>Ore actually recovered</td></tr>
          </tbody>
        </table>
        <div className="help-callout help-tip">
          <strong>Implied breakeven grades</strong> are shown in the sidebar under "Implied Cutoff Grades (Lane's Theory)". These give the theoretical minimum grade for each cost definition.
        </div>
      </div>
    ),
  },
  {
    id: 'csv',
    icon: '📄',
    title: 'CSV Format',
    content: (
      <div>
        <p>The parser auto-detects origin, cell size, and grid dimensions from the file. Supported format:</p>
        <pre className="help-code">{`Model Origin,4500,3600,-600
Cell Sizes,5,5,5
Number of Cells,300,60,200
IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY
1,4502.5,3602.5,-597.5,5,5,5,8.234,2.71
2,4502.5,3607.5,-597.5,5,5,5,3.112,2.69
...`}</pre>
        <ul>
          <li><code>XC, YC, ZC</code> — block centroid coordinates (m)</li>
          <li><code>AU</code> — gold grade (g/t)</li>
          <li><code>DENSITY</code> — bulk density (t/m³), typically 2.65–2.85</li>
          <li>Header rows with <code>Model Origin</code>, <code>Cell Sizes</code>, <code>Number of Cells</code> are optional — the parser infers them from the data if absent</li>
        </ul>
        <div className="help-callout">
          <strong>Large files:</strong> Models over ~50 MB should be placed in the server's <code>data/</code> directory and loaded via the pre-load list (avoids browser upload timeout).
        </div>
      </div>
    ),
  },
  {
    id: 'compare',
    icon: '⚖',
    title: 'Compare Scenarios',
    content: (
      <div>
        <p>The <strong>Compare Scenarios</strong> tab runs the optimizer twice with independent parameters and shows a side-by-side metric table.</p>
        <ul>
          <li>Each scenario has its own cutoff grade and full set of economic parameters</li>
          <li>Metrics compared: stope count, mining levels, head grade, contained Au, recovered Au, ore tonnes, waste tonnes, total NSV</li>
          <li>Default scenarios: A = 10 g/t cutoff, B = 3 g/t cutoff — useful for sensitivity analysis</li>
        </ul>
        <div className="help-callout help-tip">
          <strong>Use case:</strong> Compare high-grade selective mining (high cutoff, fewer stopes, higher grade) vs bulk mining (low cutoff, more stopes, lower grade but higher total tonnes).
        </div>
      </div>
    ),
  },
  {
    id: 'tech',
    icon: '🦀',
    title: 'Technology Stack',
    content: (
      <div>
        <table className="help-table">
          <thead><tr><th>Layer</th><th>Technology</th><th>Role</th></tr></thead>
          <tbody>
            <tr><td>Frontend</td><td>React 18 + Vite</td><td>UI, charts, controls</td></tr>
            <tr><td>3D Rendering</td><td>React Three Fiber + Three.js</td><td>WebGL stope viewer</td></tr>
            <tr><td>Backend API</td><td>Python 3.11 + FastAPI</td><td>REST endpoints</td></tr>
            <tr><td>CSV parsing</td><td>Polars</td><td>Fast block model loading</td></tr>
            <tr><td>Computation</td><td><strong>Rust (PyO3 / maturin)</strong></td><td>DP optimizer, sliding sums</td></tr>
            <tr><td>Parallelism</td><td><strong>Rayon</strong></td><td>GIL-free multi-core threading</td></tr>
            <tr><td>Fallback</td><td>NumPy + ThreadPoolExecutor</td><td>When Rust wheel unavailable</td></tr>
          </tbody>
        </table>
        <p style={{marginTop:'0.8rem', color:'#aaa', fontSize:'0.85rem'}}>
          See <strong>Performance</strong> tab for live CPU utilisation and per-stage timing. Full technical notes are in <code>docs/technical-notes.md</code> and <code>docs/improvement.md</code>.
        </p>
      </div>
    ),
  },
]

export default function HelpPanel() {
  const [active, setActive] = useState('intro')
  const section = SECTIONS.find(s => s.id === active)

  return (
    <div className="help-panel">
      <div className="help-sidebar">
        <div className="help-sidebar-title">OreVista Help</div>
        {SECTIONS.map(s => (
          <button
            key={s.id}
            className={`help-nav-btn ${active === s.id ? 'active' : ''}`}
            onClick={() => setActive(s.id)}
          >
            <span className="help-nav-icon">{s.icon}</span>
            {s.title}
          </button>
        ))}
      </div>
      <div className="help-content">
        <h2 className="help-content-title">
          <span style={{marginRight: '0.5rem'}}>{section.icon}</span>
          {section.title}
        </h2>
        <div className="help-body">
          {section.content}
        </div>
      </div>
    </div>
  )
}
