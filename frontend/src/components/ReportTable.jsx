import { useState } from 'react'
import StopDetailModal from './StopDetailModal.jsx'

const COLUMNS = [
  { key: 'stope_id',      label: 'Stope ID',         group: 'id',    fmt: v => v,                                                              align: 'left'  },
  { key: 'level_name',    label: 'Level',             group: 'id',    fmt: v => v ?? '—',                                                       align: 'left'  },
  { key: 'easting',       label: 'Easting (m)',        group: 'coord', fmt: v => v?.toFixed(1) ?? '—',                                           align: 'right' },
  { key: 'northing',      label: 'Northing (m)',       group: 'coord', fmt: v => v?.toFixed(1) ?? '—',                                           align: 'right' },
  { key: 'rl',            label: 'RL (m)',             group: 'coord', fmt: v => v?.toFixed(1) ?? '—',                                           align: 'right' },
  { key: 'strike_length', label: 'Strike (m)',         group: 'geom',  fmt: v => v?.toFixed(0) ?? '—',                                           align: 'right' },
  { key: 'stope_height',  label: 'Height (m)',         group: 'geom',  fmt: v => v?.toFixed(0) ?? '—',                                           align: 'right' },
  { key: 'stope_width',   label: 'Width (m)',          group: 'geom',  fmt: v => v?.toFixed(0) ?? '—',                                           align: 'right' },
  { key: 'ore_tonnes',    label: 'Ore Tonnes (t)',     group: 'mass',  fmt: v => v?.toLocaleString() ?? '—',                                     align: 'right' },
  { key: 'tonnes',        label: 'Total Tonnes (t)',   group: 'mass',  fmt: v => v?.toLocaleString() ?? '—',                                     align: 'right' },
  { key: 'dilution_pct',  label: 'Dilution %',         group: 'mass',  fmt: v => v != null ? v.toFixed(1) + '%' : '—',                          align: 'right' },
  { key: 'head_grade',    label: 'Head Grade (g/t)',   group: 'grade', fmt: v => v?.toFixed(2) ?? '—',                                           align: 'right' },
  { key: 'contained_oz',  label: 'Contained Au (oz)',  group: 'metal', fmt: v => v?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? '—', align: 'right' },
  { key: 'recovered_oz',  label: 'Recovered Au (oz)',  group: 'metal', fmt: v => v?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? '—', align: 'right' },
  { key: 'nsr_per_t',     label: 'NSR ($/t)',          group: 'econ',  fmt: v => v != null ? '$' + v.toFixed(0) : '—',                          align: 'right' },
  { key: 'nsv_usd',       label: 'Total NSR ($)',      group: 'econ',  fmt: v => v != null ? '$' + (v / 1e6).toFixed(3) + 'M' : '—',            align: 'right' },
]

const C1 = '#f59e0b'  // amber  — quantities / mass
const C2 = '#10b981'  // teal   — grades / values / money
const C3 = '#e5e7eb'  // light  — neutral / count

const GROUP_COLORS = {
  id: C3, coord: C3, geom: C3,
  mass: C1, grade: C2, metal: C2, econ: C2,
}

const GROUP_LABELS = { coord: 'Coords', geom: 'Geometry', mass: 'Tonnage', grade: 'Grade', metal: 'Metal', econ: 'NSR' }

function KpiCard({ label, value, unit, sub, color, border }) {
  return (
    <div style={{
      flex: 1, minWidth: 120,
      background: '#0d1117',
      border: `1px solid ${border || '#1f2937'}`,
      borderTop: `3px solid ${color}`,
      borderRadius: 6, padding: '14px 18px',
      display: 'flex', flexDirection: 'column', gap: 4,
    }}>
      <div style={{ fontSize: '0.65rem', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: 'Inter', fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
        <span style={{ fontSize: '1.55rem', fontWeight: 700, color, fontFamily: 'var(--mono)', lineHeight: 1 }}>{value}</span>
        {unit && <span style={{ fontSize: '0.75rem', color: '#4b5563', fontFamily: 'var(--mono)' }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontSize: '0.65rem', color: '#4b5563', fontFamily: 'var(--mono)' }}>{sub}</div>}
    </div>
  )
}

export default function ReportTable({ stopes, summary, onDownloadCsv }) {
  const [sortKey,      setSortKey]      = useState('head_grade')
  const [sortDesc,     setSortDesc]     = useState(true)
  const [search,       setSearch]       = useState('')
  const [hiddenGroups, setHiddenGroups] = useState(new Set(['geom']))
  const [selected,     setSelected]     = useState(null)
  const [page,         setPage]         = useState(0)
  const PAGE_SIZE = 100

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

  const toggleGroup = g => setHiddenGroups(prev => {
    const n = new Set(prev); n.has(g) ? n.delete(g) : n.add(g); return n
  })

  const filtered = stopes.filter(s =>
    s.stope_id.toLowerCase().includes(search.toLowerCase()) ||
    (s.level_name ?? '').toLowerCase().includes(search.toLowerCase())
  )
  const sorted = [...filtered].sort((a, b) => {
    const va = a[sortKey] ?? 0, vb = b[sortKey] ?? 0
    if (typeof va === 'string') return sortDesc ? vb.localeCompare(va) : va.localeCompare(vb)
    return sortDesc ? vb - va : va - vb
  })

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE)
  const pageRows   = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const visibleCols = COLUMNS.filter(c => !hiddenGroups.has(c.group))

  const totalContained = stopes.reduce((s, x) => s + (x.contained_oz ?? x.gold_oz ?? 0), 0)
  const totalRecovered = stopes.reduce((s, x) => s + (x.recovered_oz ?? 0), 0)

  return (
    <>
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#060b14', overflow: 'hidden' }}>

      {/* ── KPI bar ── */}
      {summary && (
        <div style={{
          display: 'flex', gap: 10, padding: '14px 20px', flexShrink: 0,
          borderBottom: '1px solid #1f2937', overflowX: 'auto',
        }}>
          <KpiCard label="Stopes"       value={stopes.length.toLocaleString()}                           color={C3} />
          <KpiCard label="Ore Tonnes"   value={(summary.total_ore_tonnes / 1e6).toFixed(2)} unit="Mt"  color={C1} />
          <KpiCard label="Head Grade"   value={summary.avg_grade_gt.toFixed(2)}             unit="g/t" color={C2} />
          <KpiCard label="Contained Au" value={(totalContained / 1000).toFixed(1)}          unit="koz" color={C1} />
          <KpiCard label="Recovered Au" value={(totalRecovered / 1000).toFixed(1)}          unit="koz" color={C2} />
          <KpiCard label="Total NSR"    value={'$' + (summary.total_nsv_usd / 1e6).toFixed(1)} unit="M" color={C2} />
          <KpiCard label="Dilution"     value={(summary.overall_dilution_pct ?? 0).toFixed(1)} unit="%" color={C1} />
          <KpiCard label="Avg NSR"      value={'$' + (summary.avg_nsr_per_t ?? 0).toFixed(0)} unit="/t" color={C2} />
        </div>
      )}

      {/* ── Toolbar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px',
        borderBottom: '1px solid #1f2937', flexShrink: 0, flexWrap: 'wrap',
      }}>
        {/* Search */}
        <input
          type="text"
          placeholder="Search stope ID or level…"
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(0) }}
          style={{
            background: '#111827', border: '1px solid #1f2937', borderRadius: 5,
            color: '#e5e7eb', fontSize: '0.75rem', padding: '5px 10px',
            fontFamily: 'var(--mono)', width: 200, outline: 'none',
          }}
        />

        <div style={{ width: 1, height: 18, background: '#1f2937' }} />

        {/* Column group toggles */}
        {Object.entries(GROUP_LABELS).map(([g, label]) => {
          const hidden = hiddenGroups.has(g)
          return (
            <button key={g} type="button" onClick={() => toggleGroup(g)} style={{
              background: hidden ? 'transparent' : GROUP_COLORS[g] + '20',
              border: `1px solid ${hidden ? '#1f2937' : GROUP_COLORS[g]}`,
              borderRadius: 4, color: hidden ? '#374151' : GROUP_COLORS[g],
              fontSize: '0.62rem', fontWeight: 600, padding: '3px 8px',
              cursor: 'pointer', fontFamily: 'Inter',
            }}>{hidden ? '+ ' : '✕ '}{label}</button>
          )
        })}

        <div style={{ flex: 1 }} />

        {/* Row count */}
        <span style={{ fontSize: '0.72rem', color: '#4b5563', fontFamily: 'Inter' }}>
          {sorted.length.toLocaleString()} rows
        </span>

        {onDownloadCsv && (
          <button type="button" onClick={onDownloadCsv} style={{
            background: 'transparent', border: '1px solid #374151', borderRadius: 5,
            color: '#9ca3af', fontSize: '0.72rem', fontWeight: 600,
            padding: '5px 14px', cursor: 'pointer', fontFamily: 'Inter',
          }}>↓ Export CSV</button>
        )}
      </div>

      {/* ── Table ── */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{
          width: '100%', borderCollapse: 'collapse',
          fontSize: '0.72rem', fontFamily: 'JetBrains Mono, monospace',
        }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#0d1117' }}>
            {/* Group header row */}
            <tr>
              {visibleCols.map((col, i) => {
                const prev = visibleCols[i - 1]
                if (col.group === 'id') return <th key={col.key + '-g'} style={{ padding: 0 }} />
                if (prev?.group === col.group) return null
                const span = visibleCols.filter(c => c.group === col.group).length
                return (
                  <th key={col.group} colSpan={span} style={{
                    textAlign: 'center', padding: '4px 0', fontSize: '0.58rem',
                    textTransform: 'uppercase', letterSpacing: '0.1em',
                    color: GROUP_COLORS[col.group], fontFamily: 'Inter', fontWeight: 700,
                    borderBottom: `1px solid ${GROUP_COLORS[col.group]}44`,
                    borderLeft: `2px solid ${GROUP_COLORS[col.group]}33`,
                  }}>{GROUP_LABELS[col.group]}</th>
                )
              })}
            </tr>
            {/* Column header row */}
            <tr>
              {visibleCols.map((col, i) => {
                const isNewGroup = col.group !== 'id' && visibleCols[i - 1]?.group !== col.group
                return (
                  <th key={col.key} onClick={() => handleSort(col.key)} style={{
                    textAlign: col.align, padding: '6px 10px', whiteSpace: 'nowrap',
                    cursor: 'pointer', userSelect: 'none',
                    color: sortKey === col.key ? '#e5e7eb' : '#4b5563',
                    borderBottom: `2px solid ${GROUP_COLORS[col.group]}44`,
                    borderLeft: isNewGroup ? `2px solid ${GROUP_COLORS[col.group]}33` : 'none',
                    background: sortKey === col.key ? '#111827' : 'transparent',
                    fontFamily: 'Inter', fontWeight: 600, fontSize: '0.65rem',
                    letterSpacing: '0.03em',
                  }}>
                    {col.label}
                    {sortKey === col.key && (
                      <span style={{ marginLeft: 4, color: '#f59e0b' }}>{sortDesc ? '▼' : '▲'}</span>
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((s, ri) => (
              <tr
                key={s.stope_id}
                onClick={() => setSelected(s)}
                style={{ cursor: 'pointer', background: ri % 2 === 0 ? '#060b14' : '#080e18' }}
                onMouseEnter={e => e.currentTarget.style.background = '#0f1f3d'}
                onMouseLeave={e => e.currentTarget.style.background = ri % 2 === 0 ? '#060b14' : '#080e18'}
              >
                {visibleCols.map((col, i) => {
                  const isNewGroup = col.group !== 'id' && visibleCols[i - 1]?.group !== col.group
                  const val = s[col.key]
                  // Colour-code grade and NSR cells
                  let cellColor = '#9ca3af'
                  if (col.key === 'head_grade' && val != null) cellColor = val >= 10 ? '#4ade80' : val >= 5 ? '#fbbf24' : '#f87171'
                  if (col.key === 'nsr_per_t'  && val != null) cellColor = val >= 1000 ? '#4ade80' : val >= 500 ? '#fbbf24' : '#9ca3af'
                  if (col.group === 'id') cellColor = '#e5e7eb'
                  return (
                    <td key={col.key} style={{
                      textAlign: col.align, padding: '5px 10px',
                      borderBottom: '1px solid #0d1117',
                      borderLeft: isNewGroup ? `2px solid ${GROUP_COLORS[col.group]}22` : 'none',
                      color: cellColor, whiteSpace: 'nowrap',
                    }}>
                      {col.fmt(val)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Pagination ── */}
      {totalPages > 1 && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          padding: '8px 20px', borderTop: '1px solid #1f2937', flexShrink: 0,
          background: '#060b14',
        }}>
          <button onClick={() => setPage(0)}         disabled={page === 0}              style={pageBtn(page === 0)}>«</button>
          <button onClick={() => setPage(p => p-1)}  disabled={page === 0}              style={pageBtn(page === 0)}>‹</button>
          <span style={{ fontSize: '0.72rem', color: '#6b7280', fontFamily: 'Inter', minWidth: 80, textAlign: 'center' }}>
            Page {page + 1} / {totalPages}
          </span>
          <button onClick={() => setPage(p => p+1)}  disabled={page === totalPages - 1} style={pageBtn(page === totalPages - 1)}>›</button>
          <button onClick={() => setPage(totalPages - 1)} disabled={page === totalPages - 1} style={pageBtn(page === totalPages - 1)}>»</button>
        </div>
      )}
    </div>

    {selected && (
      <StopDetailModal stope={selected} allStopes={stopes} onClose={() => setSelected(null)} />
    )}
    </>
  )
}

function pageBtn(disabled) {
  return {
    background: 'transparent', border: '1px solid #1f2937', borderRadius: 4,
    color: disabled ? '#1f2937' : '#6b7280', padding: '3px 10px',
    cursor: disabled ? 'default' : 'pointer', fontSize: '0.8rem', fontFamily: 'Inter',
  }
}
