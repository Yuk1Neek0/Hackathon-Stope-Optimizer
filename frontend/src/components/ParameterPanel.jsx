import { useState } from 'react'

const DEFAULT_CUTOFF = 10.0

const PILLAR_OPTIONS = [
  { value: 0, label: 'None (0 m)'  },
  { value: 1, label: '5 m (1 block)'  },
  { value: 2, label: '10 m (2 blocks)' },
  { value: 3, label: '15 m (3 blocks)' },
]

export default function ParameterPanel({ onRun, loading, summary, loadTime, goldPrice = 3200 }) {
  const [cutoff,  setCutoff]  = useState(DEFAULT_CUTOFF)
  const [pillar,  setPillar]  = useState(1)
  const [zStart,  setZStart]  = useState('auto')

  const handleSubmit = (e) => {
    e.preventDefault()
    onRun(cutoff, pillar, zStart === 'auto' ? null : parseInt(zStart))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      {/* Stope geometry (read-only — Part 1 fixed) */}
      <div className="card">
        <div className="card-title">Fixed Stope Geometry</div>
        <div className="dim-info">
          Length (X)    20 m  →  4 blocks<br />
          Height (Y)    30 m  →  6 blocks<br />
          Thickness (Z)  5 m  →  1 block<br />
          Volume      3 000 m³
        </div>
      </div>

      {/* Cutoff grade control */}
      <div className="card">
        <div className="card-title">Economic Parameters</div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          <div className="field">
            <label>Cutoff Grade (g/t Au)</label>
            <div className="range-row">
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={cutoff}
                onChange={e => setCutoff(parseFloat(e.target.value))}
                style={{ flex: 1 }}
              />
              <span className="range-value">{cutoff.toFixed(1)}</span>
            </div>
            <input
              type="number"
              min={0.1}
              max={30}
              step={0.1}
              value={cutoff}
              onChange={e => setCutoff(parseFloat(e.target.value) || DEFAULT_CUTOFF)}
            />
          </div>

          <div className="field">
            <label>Min Pillar Width</label>
            <select
              value={pillar}
              onChange={e => setPillar(parseInt(e.target.value))}
            >
              {PILLAR_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Z Level Start</label>
            <select
              value={zStart}
              onChange={e => setZStart(e.target.value)}
            >
              <option value="auto">Auto (best gold)</option>
              {[0,1,2,3,4,5].map(n => (
                <option key={n} value={n}>Offset {n} ({n * 5} m)</option>
              ))}
            </select>
          </div>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={loading}
          >
            {loading
              ? <><span className="spinner" /> Running…</>
              : '▶  Run Optimization'
            }
          </button>
        </form>
      </div>

      {/* Summary metrics */}
      {summary && (
        <div className="card">
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Last Run Results</span>
            {summary.runtime_ms != null && (
              <span className="runtime-badge">{summary.runtime_ms} ms</span>
            )}
          </div>
          <div className="metric-grid">
            <div className="metric">
              <div className="metric-label">Economic Stopes</div>
              <div className="metric-value">{summary.total_stopes.toLocaleString()}</div>
            </div>
            <div className="metric">
              <div className="metric-label">Mining Levels</div>
              <div className="metric-value">{summary.mining_levels}</div>
            </div>
            <div className="metric">
              <div className="metric-label">Avg Grade</div>
              <div className="metric-value gold">{summary.avg_grade_gt.toFixed(2)} g/t</div>
            </div>
            <div className="metric">
              <div className="metric-label">Gold (oz)</div>
              <div className="metric-value green">
                {summary.total_gold_oz > 1e6
                  ? (summary.total_gold_oz / 1e6).toFixed(2) + ' Moz'
                  : summary.total_gold_oz.toLocaleString(undefined, { maximumFractionDigits: 0 }) + ' oz'
                }
              </div>
            </div>
            <div className="metric">
              <div className="metric-label">Ore Tonnes</div>
              <div className="metric-value">{(summary.total_ore_tonnes / 1e6).toFixed(2)} Mt</div>
            </div>
            <div className="metric">
              <div className="metric-label">Waste Tonnes</div>
              <div className="metric-value" style={{ color: '#6b7280' }}>
                {(summary.total_waste_tonnes / 1e6).toFixed(2)} Mt
              </div>
            </div>
            <div className="metric" style={{ gridColumn: 'span 2' }}>
              <div className="metric-label">Total NSV @ ${goldPrice.toLocaleString()}/oz</div>
              <div className="metric-value green">
                ${(summary.total_gold_oz * goldPrice / 1e6).toFixed(1)}M USD
              </div>
            </div>
          </div>
          {summary.level_elevations?.length > 0 && (
            <div style={{ marginTop: 8, fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
              Levels (m): {summary.level_elevations.slice(0, 5).join(', ')}
              {summary.level_elevations.length > 5 && ` … +${summary.level_elevations.length - 5} more`}
            </div>
          )}
        </div>
      )}

      {/* Model load info */}
      {loadTime != null && (
        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          Block model loaded in {loadTime}s · WAG grid pre-computed
        </div>
      )}
    </div>
  )
}
