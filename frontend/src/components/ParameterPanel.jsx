import React, { useState } from 'react'

const DEFAULT_CUTOFF = 10.0

export default function ParameterPanel({ onRun, loading, summary, loadTime }) {
  const [cutoff, setCutoff] = useState(DEFAULT_CUTOFF)

  const handleSubmit = (e) => {
    e.preventDefault()
    onRun(cutoff)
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
              <div className="metric-label">Avg Grade</div>
              <div className="metric-value gold">{summary.avg_grade_gt.toFixed(2)} g/t</div>
            </div>
            <div className="metric">
              <div className="metric-label">Total Tonnes</div>
              <div className="metric-value">{(summary.total_tonnes / 1e6).toFixed(2)} Mt</div>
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
          </div>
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
