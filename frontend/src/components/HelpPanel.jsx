import { useState } from 'react'

const GROUPS = [
  {
    items: [
      { id: 'intro',    title: 'Welcome to OreVista' },
      { id: 'workflow', title: 'Typical Workflow' },
    ],
  },
  {
    items: [
      { id: 'viewer',    title: '3D Viewer Controls',      hint: 'rotate · pan · zoom · click' },
      { id: 'cutoff',   title: 'Cutoff Grade Methods',    hint: 'WAG / NSV filter' },
      { id: 'algorithm',title: 'Optimization Algorithm',  hint: 'DP + Rust/Rayon' },
    ],
  },
  {
    items: [
      { id: 'params',  title: 'Economic Parameters',  hint: '$50/t mining · 92% rec.' },
      { id: 'csv',     title: 'CSV Block Model Format' },
      { id: 'compare', title: 'Compare Scenarios' },
    ],
  },
  {
    items: [
      { id: 'tech', title: 'Technology Stack', hint: 'React · FastAPI · Rust' },
    ],
  },
]

const CONTENT = {
  intro: {
    title: 'Welcome to OreVista',
    body: (
      <>
        <p>OreVista is a <strong>3D stope shape optimizer</strong> for underground gold mining. Given a block model (a 3D grid of ore grades and densities), it finds the best rectangular stope positions that maximise gold recovery above a cutoff grade.</p>
        <table className="help-table" style={{ marginTop: 12 }}>
          <tbody>
            <tr><td>Length (X)</td><td>20 m → 4 blocks</td></tr>
            <tr><td>Thickness (Y)</td><td>5 m → 1 block</td></tr>
            <tr><td>Height (Z)</td><td>30 m → 6 blocks</td></tr>
            <tr><td>Block size</td><td>5 × 5 × 5 m</td></tr>
            <tr><td>Min cutoff grade</td><td>10 g/t Au (WAG)</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  workflow: {
    title: 'Typical Workflow',
    body: (
      <ol className="help-steps">
        {[
          ['Load block model', 'Click ↑ Upload CSV in the top bar. Default model loads on startup.'],
          ['Set cutoff grade', 'Use the WAG Mode slider. Hackathon minimum is 10 g/t.'],
          ['Adjust economics', 'Expand Economic Parameters. Live gold price is auto-fetched.'],
          ['Run optimization', 'Click ▶ Run Optimization. Results appear in under a second.'],
          ['Explore results', 'Switch tabs: 3D View, Report Table, Grade–Tonnage, Compare.'],
          ['Export', 'Use ↓ DXF for CAD software or ↓ CSV for tabular results.'],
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
            <tr><td>Select stope</td><td>Click</td></tr>
            <tr><td>Filter by area</td><td>✂ Snip → drag rectangle</td></tr>
            <tr><td>Screenshot</td><td>Screenshot / ✂ Crop buttons</td></tr>
          </tbody>
        </table>
        <h4 style={{ marginTop: 14 }}>Camera presets</h4>
        <p><kbd>3D</kbd> · <kbd>Long Section</kbd> · <kbd>Plan View</kbd> · <kbd>Cross Section</kbd></p>
        <h4 style={{ marginTop: 14 }}>Coordinate system</h4>
        <table className="help-table">
          <thead><tr><th>Mining</th><th>3D Viewer axis</th></tr></thead>
          <tbody>
            <tr><td>Easting (X)</td><td>X →</td></tr>
            <tr><td>Northing (Y)</td><td>Z (horizontal)</td></tr>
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
        <h4>WAG Mode (default)</h4>
        <p>Weighted Average Grade — weighted by density across all blocks in the stope:</p>
        <pre className="help-code">WAG = Σ(density × grade) / Σ(density)</pre>
        <p>A stope is included if WAG ≥ cutoff. This is the official Part 1 method.</p>
        <h4 style={{ marginTop: 14 }}>NSV Filter</h4>
        <p>Removes stopes with negative Net Smelter Value after all costs:</p>
        <pre className="help-code">{`NSV = recovered_oz × gold_price × (1 − royalty%)
    − (mining + processing + capex) × tonnes
    − refining × recovered_oz`}</pre>
        <div className="help-callout help-tip" style={{ marginTop: 10 }}>
          <strong>Tip:</strong> Use WAG mode for the hackathon submission. NSV is for sensitivity analysis.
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
            ['Stage 0', 'CSV parse → 3D grid (Polars)'],
            ['Stage 1', '4×1×6 sliding window sums → WAG / gold / tonnes grids'],
            ['Stage 2', 'Z-offset search — best of 6 level alignments'],
            ['Stage 3', '1D DP per (level × Y-strip) → optimal non-overlapping stopes'],
          ].map(([label, desc], i, arr) => (
            <>
              <div key={label} className="pipe-stage"><span className="pipe-label">{label}</span><span className="pipe-desc">{desc}</span></div>
              {i < arr.length - 1 && <div className="pipe-arrow">↓</div>}
            </>
          ))}
        </div>
        <table className="help-table" style={{ marginTop: 14 }}>
          <thead><tr><th>Approach</th><th>Time</th><th>Speedup</th></tr></thead>
          <tbody>
            <tr><td>Serial Python</td><td>~18 s</td><td>1×</td></tr>
            <tr><td>Python ThreadPool</td><td>~7.5 s</td><td>2.4×</td></tr>
            <tr><td>Rust + Rayon</td><td>~88 ms</td><td><strong>~200×</strong></td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  params: {
    title: 'Economic Parameters',
    body: (
      <table className="help-table">
        <thead><tr><th>Parameter</th><th>Default</th><th>Notes</th></tr></thead>
        <tbody>
          <tr><td>Gold Price</td><td>live spot</td><td>Auto-fetched every 60s</td></tr>
          <tr><td>Royalty</td><td>3% NSR</td><td>Government/streaming royalty</td></tr>
          <tr><td>Mining Cost</td><td>$50/t</td><td>Drill, blast, muck, haul</td></tr>
          <tr><td>Processing Cost</td><td>$18/t</td><td>Crush, grind, CIL/CIP leach</td></tr>
          <tr><td>Refining</td><td>$20/oz</td><td>Smelting + doré transport</td></tr>
          <tr><td>G&A Overhead</td><td>$5/t</td><td>General & administrative</td></tr>
          <tr><td>Sustaining CapEx</td><td>$5/t</td><td>Development + equipment</td></tr>
          <tr><td>Dilution</td><td>15%</td><td>Waste mixed at stope walls</td></tr>
          <tr><td>Mining Recovery</td><td>90%</td><td>Ore actually recovered</td></tr>
        </tbody>
      </table>
    ),
  },
  csv: {
    title: 'CSV Block Model Format',
    body: (
      <>
        <pre className="help-code">{`Model Origin,4500,3600,-600
Cell Sizes,5,5,5
Number of Cells,300,60,200
IJK,XC,YC,ZC,XINC,YINC,ZINC,AU,DENSITY
1,4502.5,3602.5,-597.5,5,5,5,8.234,2.71
2,4502.5,3607.5,-597.5,5,5,5,3.112,2.69`}</pre>
        <ul style={{ marginTop: 10 }}>
          <li><code>XC, YC, ZC</code> — block centroid coordinates (m)</li>
          <li><code>AU</code> — gold grade (g/t)</li>
          <li><code>DENSITY</code> — bulk density (t/m³)</li>
          <li>Header rows are optional — parser infers from data if absent</li>
        </ul>
      </>
    ),
  },
  compare: {
    title: 'Compare Scenarios',
    body: (
      <>
        <p>Runs the optimizer twice with independent parameters and shows side-by-side metrics.</p>
        <ul style={{ marginTop: 8 }}>
          <li>Each scenario has its own cutoff grade and full economics</li>
          <li>Δ column shows % difference B vs A</li>
          <li>Default: A = 10 g/t (high grade), B = 3 g/t (bulk mining)</li>
        </ul>
        <div className="help-callout help-tip" style={{ marginTop: 10 }}>
          <strong>Use case:</strong> High-grade selective mining vs bulk mining sensitivity.
        </div>
      </>
    ),
  },
  tech: {
    title: 'Technology Stack',
    body: (
      <table className="help-table">
        <thead><tr><th>Layer</th><th>Technology</th></tr></thead>
        <tbody>
          <tr><td>Frontend</td><td>React 18 + Vite + Three.js (R3F)</td></tr>
          <tr><td>Backend API</td><td>Python 3.11 + FastAPI</td></tr>
          <tr><td>CSV parsing</td><td>Polars</td></tr>
          <tr><td>Computation</td><td><strong>Rust (PyO3 / maturin) + Rayon</strong></td></tr>
          <tr><td>Fallback</td><td>NumPy + ThreadPoolExecutor</td></tr>
        </tbody>
      </table>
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
