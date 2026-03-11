import { useState } from 'react'

const COLUMNS = [
  { key: 'stope_id',    label: 'Stope ID',     fmt: v => v,                      align: 'left'  },
  { key: 'avg_grade',   label: 'Grade (g/t)',   fmt: v => v?.toFixed(2) ?? '—',   align: 'right' },
  { key: 'avg_density', label: 'Density (t/m³)',fmt: v => v?.toFixed(3) ?? '—',   align: 'right' },
  { key: 'tonnes',      label: 'Tonnes',        fmt: v => v?.toLocaleString() ?? '—', align: 'right' },
  { key: 'ore_tonnes',  label: 'Ore Tonnes',    fmt: v => v?.toLocaleString() ?? '—', align: 'right' },
  { key: 'dilution_pct',label: 'Dilution %',    fmt: v => v != null ? v.toFixed(1) + '%' : '—', align: 'right' },
  { key: 'gold_grams',  label: 'Gold (g)',      fmt: v => v.toLocaleString(undefined, { maximumFractionDigits: 0 }), align: 'right' },
  { key: 'gold_oz',     label: 'Gold (oz)',     fmt: v => v.toLocaleString(undefined, { maximumFractionDigits: 0 }), align: 'right' },
  { key: 'nsv_usd',    label: 'NSV (USD)',     fmt: v => v != null ? '$' + v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '—', align: 'right' },
  { key: 'volume',      label: 'Volume (m³)',   fmt: v => v.toLocaleString(),     align: 'right' },
  { key: 'x_min',       label: 'X min',         fmt: v => v.toFixed(1),           align: 'right' },
  { key: 'x_max',       label: 'X max',         fmt: v => v.toFixed(1),           align: 'right' },
  { key: 'y_min',       label: 'Y min',         fmt: v => v.toFixed(1),           align: 'right' },
  { key: 'y_max',       label: 'Y max',         fmt: v => v.toFixed(1),           align: 'right' },
  { key: 'z_min',       label: 'Z min',         fmt: v => v.toFixed(1),           align: 'right' },
  { key: 'z_max',       label: 'Z max',         fmt: v => v.toFixed(1),           align: 'right' },
]

export default function ReportTable({ stopes, summary }) {
  const [sortKey,  setSortKey]  = useState('avg_grade')
  const [sortDesc, setSortDesc] = useState(true)
  const [search,   setSearch]   = useState('')
  const [page,     setPage]     = useState(0)
  const PAGE_SIZE = 50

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
    setPage(0)
  }

  const filtered = stopes.filter(s =>
    s.stope_id.toLowerCase().includes(search.toLowerCase())
  )

  const sorted = [...filtered].sort((a, b) => {
    const va = a[sortKey], vb = b[sortKey]
    if (typeof va === 'string') return sortDesc ? vb.localeCompare(va) : va.localeCompare(vb)
    return sortDesc ? vb - va : va - vb
  })

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE)
  const pageRows   = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--border)', alignItems: 'center' }}>
        <input
          type="text"
          placeholder="Filter by stope ID…"
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(0) }}
          style={{
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            color: 'var(--text)',
            fontSize: '0.8rem',
            padding: '5px 10px',
            fontFamily: 'var(--mono)',
            width: 200,
          }}
        />
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', flex: 1 }}>
          {filtered.length.toLocaleString()} stopes
          {summary && (
            <> · {(summary.total_tonnes / 1e6).toFixed(2)} Mt ·{' '}
              <span style={{ color: 'var(--primary)' }}>
                {summary.total_gold_oz > 1e6
                  ? (summary.total_gold_oz / 1e6).toFixed(2) + ' Moz'
                  : summary.total_gold_oz.toLocaleString(undefined, { maximumFractionDigits: 0 }) + ' oz'
                }{' '}Au
              </span>
            </>
          )}
        </span>

        {totalPages > 1 && (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>‹</button>
            <span>{page + 1} / {totalPages}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page === totalPages - 1}>›</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {COLUMNS.map(col => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  style={{ cursor: 'pointer', textAlign: col.align, userSelect: 'none' }}
                >
                  {col.label}
                  {sortKey === col.key && (
                    <span style={{ marginLeft: 4, color: 'var(--primary)' }}>
                      {sortDesc ? '▼' : '▲'}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map(s => (
              <tr key={s.stope_id}>
                {COLUMNS.map(col => (
                  <td key={col.key} style={{ textAlign: col.align }}>
                    {col.fmt(s[col.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
