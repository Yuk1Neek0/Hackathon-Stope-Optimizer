import { useState } from 'react'
import StopDetailModal from './StopDetailModal.jsx'

const COLUMNS = [
  { key: 'stope_id',      label: 'Stope ID',          group: 'id',   fmt: v => v,                                               align: 'left'  },
  { key: 'level_name',    label: 'Level',             group: 'id',   fmt: v => v ?? '—',                                        align: 'left'  },
  { key: 'easting',       label: 'Easting (m)',        group: 'coord',fmt: v => v?.toFixed(1) ?? '—',                            align: 'right' },
  { key: 'northing',      label: 'Northing (m)',       group: 'coord',fmt: v => v?.toFixed(1) ?? '—',                            align: 'right' },
  { key: 'rl',            label: 'RL (m)',             group: 'coord',fmt: v => v?.toFixed(1) ?? '—',                            align: 'right' },
  { key: 'strike_length', label: 'Strike (m)',         group: 'geom', fmt: v => v?.toFixed(0) ?? '—',                            align: 'right' },
  { key: 'stope_height',  label: 'Height (m)',         group: 'geom', fmt: v => v?.toFixed(0) ?? '—',                            align: 'right' },
  { key: 'stope_width',   label: 'Width (m)',          group: 'geom', fmt: v => v?.toFixed(0) ?? '—',                            align: 'right' },
  { key: 'ore_tonnes',    label: 'Ore Tonnes (t)',     group: 'mass', fmt: v => v?.toLocaleString() ?? '—',                      align: 'right' },
  { key: 'tonnes',        label: 'Total Tonnes (t)',   group: 'mass', fmt: v => v?.toLocaleString() ?? '—',                      align: 'right' },
  { key: 'dilution_pct',  label: 'Dilution %',         group: 'mass', fmt: v => v != null ? v.toFixed(1) + '%' : '—',           align: 'right' },
  { key: 'head_grade',    label: 'Head Grade (g/t)',   group: 'grade',fmt: v => v?.toFixed(2) ?? '—',                            align: 'right' },
  { key: 'contained_oz',  label: 'Contained Au (oz)',  group: 'metal',fmt: v => v?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? '—', align: 'right' },
  { key: 'recovered_oz',  label: 'Recovered Au (oz)',  group: 'metal',fmt: v => v?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? '—', align: 'right' },
  { key: 'nsr_per_t',     label: 'NSR ($/t)',          group: 'econ', fmt: v => v != null ? '$' + v.toFixed(0) : '—',           align: 'right' },
  { key: 'nsv_usd',       label: 'Total NSR ($)',      group: 'econ', fmt: v => v != null ? '$' + (v / 1e6).toFixed(3) + 'M' : '—', align: 'right' },
]

const GROUP_COLORS = {
  id: '#6b7280', coord: '#60a5fa', geom: '#8b5cf6',
  mass: '#f59e0b', grade: '#10b981', metal: '#f59e0b', econ: '#4ade80',
}

export default function ReportTable({ stopes, summary, onDownloadCsv }) {
  const [sortKey,  setSortKey]  = useState('head_grade')
  const [sortDesc, setSortDesc] = useState(true)
  const [search,   setSearch]   = useState('')
  const [hiddenGroups, setHiddenGroups] = useState(new Set(['geom']))
  const [selected, setSelected] = useState(null)
  const [showAll,  setShowAll]  = useState(false)

  if (!stopes || stopes.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📋</div>
        <div>No results yet — run optimization first</div>
      </div>
    )
  }

  const handleSort = (key) => {
    if (key === sortKey) setSortDesc(d => !d)
    else { setSortKey(key); setSortDesc(true) }
  }

  const filtered = stopes.filter(s =>
    s.stope_id.toLowerCase().includes(search.toLowerCase()) ||
    (s.level_name ?? '').toLowerCase().includes(search.toLowerCase())
  )
  const sorted = [...filtered].sort((a, b) => {
    const va = a[sortKey] ?? 0, vb = b[sortKey] ?? 0
    if (typeof va === 'string') return sortDesc ? vb.localeCompare(va) : va.localeCompare(vb)
    return sortDesc ? vb - va : va - vb
  })

  const visibleCols = COLUMNS.filter(c => !hiddenGroups.has(c.group))

  const totalContained = stopes.reduce((s, x) => s + (x.contained_oz ?? x.gold_oz ?? 0), 0)
  const totalRecovered = stopes.reduce((s, x) => s + (x.recovered_oz ?? 0), 0)

  const metrics = summary ? [
    { label: 'Stopes',       value: stopes.length.toLocaleString(),                       unit: '',     color: '#e5e7eb', accent: '#374151',  size: 'lg' },
    { label: 'Ore Tonnes',   value: (summary.total_ore_tonnes / 1e6).toFixed(2),          unit: 'Mt',   color: '#f59e0b', accent: '#f59e0b',  size: 'lg' },
    { label: 'Head Grade',   value: summary.avg_grade_gt.toFixed(2),                      unit: 'g/t',  color: '#10b981', accent: '#10b981',  size: 'lg' },
    { label: 'Contained Au', value: (totalContained / 1000).toFixed(1),                   unit: 'koz',  color: '#fbbf24', accent: '#fbbf24',  size: 'lg' },
    { label: 'Recovered Au', value: (totalRecovered / 1000).toFixed(1),                   unit: 'koz',  color: '#4ade80', accent: '#4ade80',  size: 'lg' },
    { label: 'Total NSR',    value: '$' + (summary.total_nsv_usd / 1e6).toFixed(1),       unit: 'M',    color: '#4ade80', accent: '#4ade80',  size: 'lg' },
    { label: 'Total Mined',  value: (summary.total_tonnes / 1e6).toFixed(2),              unit: 'Mt',   color: '#9ca3af', accent: '#374151',  size: 'sm' },
    { label: 'Dilution',     value: (summary.overall_dilution_pct ?? 0).toFixed(1),       unit: '%',    color: '#f59e0b', accent: '#f59e0b',  size: 'sm' },
    { label: 'Avg NSR',      value: '$' + (summary.avg_nsr_per_t ?? 0).toFixed(0),        unit: '/t',   color: '#4ade80', accent: '#4ade80',  size: 'sm' },
  ] : []

  return (
    <>
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#060b14', overflow: 'hidden' }}>

      {/* ── Full-screen metric grid ── */}
      {metrics.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gridTemplateRows: 'repeat(3, 1fr)',
          flex: 1,
          gap: '1px',
          background: '#1f2937',
          border: '1px solid #1f2937',
        }}>
          {metrics.map(({ label, value, unit, color, accent, size }) => (
            <div key={label} style={{
              display: 'flex', flexDirection: 'column', justifyContent: 'center',
              padding: '28px 36px',
              background: '#0a0e1a',
              position: 'relative', overflow: 'hidden',
            }}>
              {/* top accent bar */}
              <div style={{
                position: 'absolute', top: 0, left: 0, right: 0, height: 3,
                background: `linear-gradient(90deg, ${accent}, ${accent}44)`,
              }} />
              {/* subtle radial glow in card corner */}
              <div style={{
                position: 'absolute', top: -40, right: -40,
                width: 160, height: 160, borderRadius: '50%',
                background: `radial-gradient(circle, ${accent}18 0%, transparent 70%)`,
                pointerEvents: 'none',
              }} />
              <span style={{
                fontSize: '0.82rem',
                color: '#9ca3af', textTransform: 'uppercase',
                letterSpacing: '0.1em', marginBottom: 12,
                fontFamily: 'Inter', fontWeight: 600,
              }}>{label}</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{
                  fontSize: size === 'lg' ? 'clamp(2rem, 4vw, 3.5rem)' : 'clamp(1.4rem, 2.5vw, 2.2rem)',
                  color, fontFamily: 'var(--mono)', fontWeight: 700, lineHeight: 1,
                }}>{value}</span>
                {unit && <span style={{
                  fontSize: size === 'lg' ? '1.1rem' : '0.9rem',
                  color: '#4b5563', fontFamily: 'var(--mono)', fontWeight: 500,
                }}>{unit}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Action bar ── */}
      <div style={{
        display: 'flex', gap: 12, padding: '14px 20px',
        alignItems: 'center', justifyContent: 'center',
        borderTop: '1px solid #1f2937', flexShrink: 0,
        background: '#060b14',
      }}>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          style={{
            background: '#f59e0b', border: 'none',
            borderRadius: 8, color: '#0a0e1a',
            fontSize: '0.95rem', fontWeight: 700, padding: '10px 30px',
            cursor: 'pointer', fontFamily: 'Inter',
            boxShadow: '0 0 24px #f59e0b44',
          }}
        >
          View All {stopes.length.toLocaleString()} Stopes ↗
        </button>
        {onDownloadCsv && (
          <button type="button" onClick={onDownloadCsv} style={{
            background: 'transparent', border: '1px solid #374151',
            borderRadius: 8, color: '#6b7280',
            fontSize: '0.85rem', fontWeight: 600, padding: '10px 24px',
            cursor: 'pointer', fontFamily: 'Inter',
          }}>↓ Export CSV</button>
        )}
      </div>
    </div>

    {selected && (
      <StopDetailModal stope={selected} allStopes={stopes} onClose={() => setSelected(null)} />
    )}

    {showAll && (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 2000,
        background: 'rgba(0,0,0,0.85)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
        onClick={e => { if (e.target === e.currentTarget) setShowAll(false) }}
      >
        <div style={{
          background: '#0d1117', border: '1px solid #1f2937',
          borderRadius: 10, width: '95vw', height: '92vh',
          display: 'flex', flexDirection: 'column',
          boxShadow: '0 8px 40px rgba(0,0,0,0.7)',
        }}>
          {/* Modal header */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '10px 16px', borderBottom: '1px solid #1f2937', flexShrink: 0, gap: 12,
          }}>
            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#e5e7eb', fontFamily: 'Inter' }}>
              All Stopes — {sorted.length.toLocaleString()} results
            </span>

            {/* Search */}
            <input
              type="text"
              placeholder="Filter by stope ID or level…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                background: '#111827', border: '1px solid #1f2937',
                borderRadius: 6, color: '#e5e7eb',
                fontSize: '0.78rem', padding: '4px 10px',
                fontFamily: 'var(--mono)', width: 220,
              }}
            />

            {/* Column toggles */}
            <div style={{ display: 'flex', gap: 4 }}>
              {[
                { g: 'coord', label: 'Coords'  },
                { g: 'geom',  label: 'Geometry' },
                { g: 'mass',  label: 'Tonnage'  },
                { g: 'grade', label: 'Grade'    },
                { g: 'metal', label: 'Metal'    },
                { g: 'econ',  label: 'NSR'      },
              ].map(({ g, label }) => {
                const hidden = hiddenGroups.has(g)
                return (
                  <button key={g} type="button"
                    onClick={() => setHiddenGroups(prev => { const n = new Set(prev); n.has(g) ? n.delete(g) : n.add(g); return n })}
                    style={{
                      background: hidden ? 'transparent' : GROUP_COLORS[g] + '22',
                      border: `1px solid ${hidden ? '#1f2937' : GROUP_COLORS[g]}`,
                      borderRadius: 4, color: hidden ? '#374151' : GROUP_COLORS[g],
                      fontSize: '0.62rem', fontWeight: 600, padding: '2px 7px',
                      cursor: 'pointer', fontFamily: 'Inter',
                    }}>{hidden ? '+ ' : '✕ '}{label}</button>
                )
              })}
            </div>

            <span style={{ flex: 1 }} />
            {onDownloadCsv && (
              <button type="button" onClick={onDownloadCsv} style={{
                background: 'transparent', border: '1px solid #374151',
                borderRadius: 6, color: '#9ca3af',
                fontSize: '0.72rem', fontWeight: 600, padding: '4px 12px',
                cursor: 'pointer', fontFamily: 'Inter',
              }}>↓ CSV</button>
            )}
            <button onClick={() => setShowAll(false)} style={{
              background: 'none', border: 'none', color: '#6b7280',
              cursor: 'pointer', fontSize: '1.2rem', lineHeight: 1,
            }}>✕</button>
          </div>

          {/* Table */}
          <div style={{ flex: 1, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', fontFamily: 'JetBrains Mono, monospace' }}>
              <thead style={{ position: 'sticky', top: 0, background: '#0d1117', zIndex: 1 }}>
                <tr>
                  {visibleCols.map(col => (
                    <th key={col.key} onClick={() => handleSort(col.key)} style={{
                      cursor: 'pointer', textAlign: col.align, userSelect: 'none',
                      padding: '6px 10px', whiteSpace: 'nowrap',
                      borderBottom: `2px solid ${GROUP_COLORS[col.group]}33`,
                      color: GROUP_COLORS[col.group],
                    }}>
                      {col.label}{sortKey === col.key && <span style={{ marginLeft: 4, color: 'var(--primary)' }}>{sortDesc ? '▼' : '▲'}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map(s => (
                  <tr key={s.stope_id} onClick={() => setSelected(s)} style={{ cursor: 'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#1f2937'}
                    onMouseLeave={e => e.currentTarget.style.background = ''}
                  >
                    {visibleCols.map(col => (
                      <td key={col.key} style={{ textAlign: col.align, padding: '4px 10px', borderBottom: '1px solid #111827' }}>
                        {col.fmt(s[col.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )}
    </>
  )
}
