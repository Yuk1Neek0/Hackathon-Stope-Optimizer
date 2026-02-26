import React, { useState } from 'react'

const METRICS = [
  { key: 'total_stopes',    label: 'Economic Stopes',    fmt: v => v.toLocaleString() },
  { key: 'total_tonnes',    label: 'Total Tonnes',       fmt: v => (v / 1e6).toFixed(3) + ' Mt' },
  { key: 'total_volume_m3', label: 'Total Volume',       fmt: v => (v / 1e6).toFixed(3) + ' Mm³' },
  { key: 'total_gold_grams',label: 'Gold (grams)',       fmt: v => v.toLocaleString(undefined, { maximumFractionDigits: 0 }) },
  { key: 'total_gold_oz',   label: 'Gold (oz)',          fmt: v => v.toLocaleString(undefined, { maximumFractionDigits: 0 }) },
  { key: 'avg_grade_gt',    label: 'Avg Grade (g/t)',    fmt: v => v.toFixed(4) },
  { key: 'max_grade_gt',    label: 'Max Grade (g/t)',    fmt: v => v.toFixed(4) },
  { key: 'runtime_ms',      label: 'Runtime (ms)',       fmt: v => v },
]

export default function ScenarioCompare() {
  const [cutoffA, setCutoffA] = useState(10.0)
  const [cutoffB, setCutoffB] = useState(8.0)
  const [result,  setResult]  = useState(null)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState(null)

  const handleCompare = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cutoff_a: cutoffA, cutoff_b: cutoffB }),
      })
      if (!res.ok) throw new Error(await res.text())
      setResult(await res.json())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const delta = (keyA, keyB) => {
    if (!result) return null
    const a = result.scenario_a.summary[keyA]
    const b = result.scenario_b.summary[keyB ?? keyA]
    if (typeof a !== 'number' || typeof b !== 'number') return null
    const d = b - a
    const pct = a !== 0 ? ((d / a) * 100).toFixed(1) : '—'
    return { d, pct }
  }

  return (
    <div style={{ padding: 16, overflowY: 'auto', height: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, marginBottom: 16, alignItems: 'end' }}>
        <div className="field">
          <label>Scenario A — Cutoff Grade (g/t)</label>
          <input type="number" min={0.1} max={30} step={0.5} value={cutoffA}
            onChange={e => setCutoffA(parseFloat(e.target.value))} />
        </div>
        <div className="field">
          <label>Scenario B — Cutoff Grade (g/t)</label>
          <input type="number" min={0.1} max={30} step={0.5} value={cutoffB}
            onChange={e => setCutoffB(parseFloat(e.target.value))} />
        </div>
        <button className="btn btn-primary" style={{ width: 'auto', padding: '9px 20px' }}
          onClick={handleCompare} disabled={loading}>
          {loading ? <><span className="spinner" /> …</> : '⇌  Compare'}
        </button>
      </div>

      {error && (
        <div style={{ color: 'var(--danger)', fontSize: '0.8rem', marginBottom: 12 }}>
          Error: {error}
        </div>
      )}

      {result && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--mono)' }}>
                Metric
              </th>
              <th style={{ textAlign: 'right', padding: '8px 12px', color: '#f59e0b', borderBottom: '1px solid var(--border)', fontFamily: 'var(--mono)' }}>
                A — {cutoffA} g/t
              </th>
              <th style={{ textAlign: 'right', padding: '8px 12px', color: '#10b981', borderBottom: '1px solid var(--border)', fontFamily: 'var(--mono)' }}>
                B — {cutoffB} g/t
              </th>
              <th style={{ textAlign: 'right', padding: '8px 12px', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--mono)' }}>
                Δ B vs A
              </th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map(m => {
              const va = result.scenario_a.summary[m.key]
              const vb = result.scenario_b.summary[m.key]
              const d  = delta(m.key)
              return (
                <tr key={m.key} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '7px 12px', color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '0.75rem' }}>
                    {m.label}
                  </td>
                  <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: 'var(--mono)', color: '#f59e0b' }}>
                    {va != null ? m.fmt(va) : '—'}
                  </td>
                  <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: 'var(--mono)', color: '#10b981' }}>
                    {vb != null ? m.fmt(vb) : '—'}
                  </td>
                  <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: 'var(--mono)', color: d ? (d.d > 0 ? '#10b981' : '#ef4444') : 'var(--text-muted)', fontSize: '0.75rem' }}>
                    {d ? `${d.d > 0 ? '+' : ''}${d.pct}%` : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {!result && !loading && (
        <div className="empty-state">
          <div className="empty-icon">⇌</div>
          <div>Set two cutoff grades and click Compare</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Uses pre-computed WAG grid — results in milliseconds
          </div>
        </div>
      )}
    </div>
  )
}
