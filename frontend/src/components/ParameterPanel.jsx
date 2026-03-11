import React, { useState, useEffect } from 'react'

const DEFAULT_CUTOFF = 3.0   // typical underground Au cutoff 2–4 g/t

const PILLAR_OPTIONS = [
  { value: 0, label: 'None (0 m)'   },
  { value: 1, label: '5 m (1 block)'  },
  { value: 2, label: '10 m (2 blocks)' },
  { value: 3, label: '15 m (3 blocks)' },
]

// Industry benchmarks (underground hard-rock Au mine, 2026)
//   Mining cost:    $45–55/t   (shallow–moderate depth)
//   Processing:     $18/t      (standard CIL/CIP circuit)
//   Refining+Tpt:   $20/oz     (smelting + logistics)
//   Met. recovery:  92%        (cyanide leach, typical)
//   Royalty:        3%         (single government royalty)
//   Cutoff grade:   3.0 g/t    (moderate-depth underground)
const DEFAULT_ECON = {
  gold_price_usd:           5200.0,  // live price synced on load
  mining_cost_per_t:          50.0,  // $/t mined (incl. drilling, blasting, mucking)
  processing_cost_per_t:      18.0,  // $/t milled (crushing, leach, CIL)
  refining_cost_per_oz:       20.0,  // $/oz recovered (smelting + transport)
  metallurgical_recovery:     92.0,  // % — shown as %, sent as fraction
  royalty_pct:                 3.0,  // % of NSR — shown as %, sent as fraction
  dilution_factor_pct:        15.0,  // % waste diluting ore grade at stope walls
  mining_recovery_pct:        90.0,  // % of ore tonnes actually extracted
  use_nsv_filter:            false,
}

function NumField({ label, unit, value, onChange, min, max, step, hint }) {
  return (
    <div className="field">
      <label style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{label}</span>
        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '0.72rem' }}>{unit}</span>
      </label>
      <input
        type="number"
        min={min} max={max} step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
      />
      {hint && (
        <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', marginTop: 2 }}>{hint}</div>
      )}
    </div>
  )
}

export default function ParameterPanel({ onRun, loading, summary, loadTime, goldPrice = 3200 }) {
  const [cutoff,   setCutoff]   = useState(DEFAULT_CUTOFF)
  const [pillar,   setPillar]   = useState(1)
  const [zStart,   setZStart]   = useState('auto')
  const [econ,     setEcon]     = useState({ ...DEFAULT_ECON, gold_price_usd: goldPrice })
  const [econOpen, setEconOpen] = useState(false)

  const setField = (key, val) => {
    if (key === 'gold_price_usd') userChangedGoldPrice.current = true
    setEcon(prev => ({ ...prev, [key]: val }))
  }

  // Track whether user has manually overridden the gold price
  const userChangedGoldPrice = React.useRef(false)

  // Sync gold price when live fetch resolves (only if user hasn't manually changed it)
  useEffect(() => {
    if (!userChangedGoldPrice.current) {
      setEcon(prev => ({ ...prev, gold_price_usd: goldPrice }))
    }
  }, [goldPrice])

  // Implied breakeven cutoff grade from current cost inputs
  // Formula: COG (g/t) = (mining + processing) cost per tonne
  //                    ÷ net revenue per gram
  // net revenue per gram = (price × (1-royalty) × recovery - refining×recovery) / 31.1035
  const impliedCutoff = (() => {
    const rec      = econ.metallurgical_recovery / 100
    const dil      = econ.dilution_factor_pct    / 100
    const mineRec  = econ.mining_recovery_pct    / 100
    // Net revenue per oz of in-situ gold after dilution, mine recovery, met recovery, royalty, refining
    const effectiveFactor = (1 - dil) * mineRec * rec
    const netRevPerOz   = econ.gold_price_usd * (1 - econ.royalty_pct / 100) * effectiveFactor
                          - econ.refining_cost_per_oz * effectiveFactor
    const netRevPerGram = netRevPerOz / 31.1035
    const totalCostPerT = (econ.mining_cost_per_t + econ.processing_cost_per_t) * mineRec
    const cog = netRevPerGram > 0 ? totalCostPerT / netRevPerGram : null
    return cog && isFinite(cog) && cog > 0 ? cog.toFixed(2) : '—'
  })()

  const triggerRun = (econOverride = econ) => {
    // When NSV filter is on, set cutoff=0 so ALL stope positions are evaluated
    // and only NSV>0 (profitability) determines selection
    const effectiveCutoff = econOverride.use_nsv_filter ? 0 : cutoff
    onRun(
      effectiveCutoff,
      pillar,
      zStart === 'auto' ? null : parseInt(zStart),
      {
        gold_price_usd:          econOverride.gold_price_usd,
        mining_cost_per_t:       econOverride.mining_cost_per_t,
        processing_cost_per_t:   econOverride.processing_cost_per_t,
        refining_cost_per_oz:    econOverride.refining_cost_per_oz,
        metallurgical_recovery:  econOverride.metallurgical_recovery / 100,
        royalty_pct:             econOverride.royalty_pct / 100,
        dilution_factor:         econOverride.dilution_factor_pct / 100,
        mining_recovery:         econOverride.mining_recovery_pct / 100,
        use_nsv_filter:          econOverride.use_nsv_filter,
      }
    )
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    triggerRun()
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

      {/* Main form */}
      <div className="card">
        <div className="card-title">Economic Parameters</div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Cutoff grade */}
          <div className="field">
            <label style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Cutoff Grade (g/t Au)</span>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                {econ.use_nsv_filter ? 'overridden by NSV' : 'WAG mode'}
              </span>
            </label>
            <div className="range-row">
              <input
                type="range" min={0.5} max={8} step={0.5}
                value={cutoff}
                onChange={e => setCutoff(parseFloat(e.target.value))}
                style={{ flex: 1 }}
                disabled={econ.use_nsv_filter}
              />
              <span className="range-value">{cutoff.toFixed(1)}</span>
            </div>
            <input
              type="number" min={0.1} max={30} step={0.1}
              value={cutoff}
              onChange={e => setCutoff(parseFloat(e.target.value) || DEFAULT_CUTOFF)}
              disabled={econ.use_nsv_filter}
            />
          </div>

          {/* NSV filter toggle */}
          <div style={{
            background: econ.use_nsv_filter ? '#0d2d1a' : 'var(--bg)',
            border: `1px solid ${econ.use_nsv_filter ? '#16a34a' : 'var(--border)'}`,
            borderRadius: 'var(--radius)',
            padding: '8px 10px',
            transition: 'all 0.2s',
          }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={econ.use_nsv_filter}
                onChange={e => {
                  const newEcon = { ...econ, use_nsv_filter: e.target.checked }
                  setEcon(newEcon)
                  if (summary) triggerRun(newEcon)  // auto-rerun if results exist
                }}
                style={{ accentColor: '#16a34a', width: 14, height: 14 }}
              />
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text)', fontWeight: 600 }}>
                  Use NSV Filter
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  Mine stopes where NSV &gt; 0 — profit-based, ignores cutoff slider
                </div>
              </div>
            </label>
            {econ.use_nsv_filter && (
              <div style={{ marginTop: 6, fontSize: '0.7rem', color: '#4ade80', fontFamily: 'var(--mono)' }}>
                Implied breakeven ≈ {impliedCutoff} g/t at current costs
              </div>
            )}
          </div>

          {/* Pillar width */}
          <div className="field">
            <label>Min Pillar Width</label>
            <select value={pillar} onChange={e => setPillar(parseInt(e.target.value))}>
              {PILLAR_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Z Level */}
          <div className="field">
            <label>Z Level Start</label>
            <select value={zStart} onChange={e => setZStart(e.target.value)}>
              <option value="auto">Auto (best gold)</option>
              {[0,1,2,3,4,5].map(n => (
                <option key={n} value={n}>Offset {n} ({n * 5} m)</option>
              ))}
            </select>
          </div>

          {/* Collapsible cost & recovery section */}
          <div>
            <button
              type="button"
              onClick={() => setEconOpen(o => !o)}
              style={{
                width: '100%', background: 'none', border: '1px solid var(--border)',
                borderRadius: 'var(--radius)', color: 'var(--text-muted)',
                fontSize: '0.75rem', padding: '6px 10px', cursor: 'pointer',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}
            >
              <span>Cost &amp; Recovery Parameters</span>
              <span>{econOpen ? '▲' : '▼'}</span>
            </button>

            {econOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                <NumField
                  label="Gold Price" unit="USD/oz"
                  value={econ.gold_price_usd}
                  onChange={v => setField('gold_price_usd', v)}
                  min={500} max={15000} step={1}
                />
                <div style={{ marginTop: -6, fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                  Live Au spot: ${goldPrice.toLocaleString()}/oz
                  {Math.abs(econ.gold_price_usd - goldPrice) > 5 && (
                    <button
                      type="button"
                      onClick={() => { userChangedGoldPrice.current = false; setField('gold_price_usd', goldPrice) }}
                      style={{
                        marginLeft: 6, background: 'none', border: 'none',
                        color: 'var(--primary)', cursor: 'pointer',
                        fontSize: '0.65rem', textDecoration: 'underline', padding: 0,
                      }}
                    >
                      sync to live
                    </button>
                  )}
                </div>
                <NumField
                  label="Mining Cost" unit="USD/t mined"
                  value={econ.mining_cost_per_t}
                  onChange={v => setField('mining_cost_per_t', v)}
                  min={0} max={200} step={1}
                  hint="Drill, blast, muck, haul — typical underground: $30–80/t"
                />
                <NumField
                  label="Processing Cost" unit="USD/t milled"
                  value={econ.processing_cost_per_t}
                  onChange={v => setField('processing_cost_per_t', v)}
                  min={0} max={200} step={1}
                  hint="Crush, grind, CIL/CIP leach — typical: $12–25/t"
                />
                <NumField
                  label="Refining + Transport" unit="USD/oz recovered"
                  value={econ.refining_cost_per_oz}
                  onChange={v => setField('refining_cost_per_oz', v)}
                  min={0} max={100} step={0.5}
                  hint="Smelting + logistics to refinery — typical: $15–35/oz"
                />
                <NumField
                  label="Met. Recovery" unit="%"
                  value={econ.metallurgical_recovery}
                  onChange={v => setField('metallurgical_recovery', Math.min(100, Math.max(0, v)))}
                  min={0} max={100} step={0.5}
                  hint="Cyanide leach (CIL): 88–95% · Heap leach: 60–80%"
                />
                <NumField
                  label="Royalty" unit="% of NSR"
                  value={econ.royalty_pct}
                  onChange={v => setField('royalty_pct', Math.min(100, Math.max(0, v)))}
                  min={0} max={20} step={0.1}
                  hint="Government royalty — typical: 2–5% of net smelter return"
                />
                <NumField
                  label="Dilution Factor" unit="%"
                  value={econ.dilution_factor_pct}
                  onChange={v => setField('dilution_factor_pct', Math.min(50, Math.max(0, v)))}
                  min={0} max={50} step={1}
                  hint="Waste rock mixed with ore at stope walls — typical: 10–25%"
                />
                <NumField
                  label="Mining Recovery" unit="%"
                  value={econ.mining_recovery_pct}
                  onChange={v => setField('mining_recovery_pct', Math.min(100, Math.max(0, v)))}
                  min={50} max={100} step={1}
                  hint="% of ore tonnes actually extracted — typical: 85–95%"
                />
                <div style={{
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)', padding: '6px 10px',
                  fontSize: '0.72rem', color: 'var(--text-muted)',
                }}>
                  Implied breakeven cutoff:{' '}
                  <span style={{ color: 'var(--primary)', fontFamily: 'var(--mono)', fontWeight: 600 }}>
                    ~{impliedCutoff} g/t
                  </span>
                </div>
              </div>
            )}
          </div>

          <button className="btn btn-primary" type="submit" disabled={loading}>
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
            {summary.total_nsv_usd != null && (
              <div className="metric" style={{ gridColumn: 'span 2' }}>
                <div className="metric-label">Total NSV (after all costs)</div>
                <div className="metric-value" style={{ color: summary.total_nsv_usd >= 0 ? 'var(--accent)' : '#ef4444' }}>
                  ${(summary.total_nsv_usd / 1e6).toFixed(1)}M USD
                </div>
              </div>
            )}
            <div className="metric" style={{ gridColumn: 'span 2' }}>
              <div className="metric-label">Gross Revenue @ ${econ.gold_price_usd.toLocaleString()}/oz</div>
              <div className="metric-value green">
                ${(summary.total_gold_oz * econ.gold_price_usd / 1e6).toFixed(1)}M USD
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

      {loadTime != null && (
        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          Block model loaded in {loadTime}s · WAG grid pre-computed
        </div>
      )}
    </div>
  )
}
