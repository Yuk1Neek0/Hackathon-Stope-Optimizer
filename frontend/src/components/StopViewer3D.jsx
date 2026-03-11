import React, { useMemo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import Plot from 'react-plotly.js'
import StopDetailModal from './StopDetailModal.jsx'

/**
 * Build a single batched mesh3d trace from all stopes.
 * Each stope = 8 vertices + 12 triangles (6 faces × 2 triangles).
 */
function buildMesh(stopes) {
  const x = [], y = [], z = []
  const i = [], j = [], k = []
  const intensity = []
  const text = []

  stopes.forEach((s, idx) => {
    const b = idx * 8
    const { x_min: x0, x_max: x1, y_min: y0, y_max: y1, z_min: z0, z_max: z1,
            avg_grade, stope_id, tonnes, gold_oz } = s

    x.push(x0, x1, x1, x0, x0, x1, x1, x0)
    y.push(y0, y0, y1, y1, y0, y0, y1, y1)
    z.push(z0, z0, z0, z0, z1, z1, z1, z1)

    for (let n = 0; n < 8; n++) intensity.push(avg_grade)
    const label = `${stope_id}<br>Grade: ${avg_grade.toFixed(2)} g/t<br>Tonnes: ${tonnes?.toLocaleString() ?? '—'}<br>Gold: ${gold_oz?.toFixed(0) ?? '—'} oz`
    for (let n = 0; n < 8; n++) text.push(label)

    // 12 triangles — 6 faces × 2
    i.push(b+0, b+0, b+4, b+4, b+0, b+0, b+3, b+3, b+0, b+0, b+1, b+1)
    j.push(b+1, b+2, b+5, b+6, b+1, b+5, b+2, b+7, b+3, b+7, b+2, b+6)
    k.push(b+2, b+3, b+6, b+7, b+5, b+4, b+7, b+6, b+7, b+4, b+6, b+5)
  })

  return { x, y, z, i, j, k, intensity, text }
}

const GRADE_COLORSCALE = [
  [0,    '#10b981'],
  [0.33, '#f59e0b'],
  [0.66, '#ef4444'],
  [1,    '#dc2626'],
]

// Camera presets — matches how mining engineers read the orebody
const CAMERAS = {
  '3D':          { eye: { x: 1.6, y: 0.5, z: 0.8 }, up: { x: 0, y: 0, z: 1 } },
  'Long Section':{ eye: { x: 0,   y: 2.5, z: 0.2 }, up: { x: 0, y: 0, z: 1 } },  // looking along Y (Northing)
  'Plan View':   { eye: { x: 0,   y: 0,   z: 3.0 }, up: { x: 0, y: 1, z: 0 } },  // looking down (stopes appear flat)
  'Cross Section':{ eye:{ x: 2.5, y: 0,   z: 0.2 }, up: { x: 0, y: 0, z: 1 } },  // looking along X (Easting)
}

const VIEW_MODES = ['Stopes', 'Ore Body', 'Both']

export default function StopViewer3D({ stopes }) {
  const [displayMode, setDisplayMode]   = useState('Stopes')
  const [blockData,   setBlockData]     = useState(null)
  const [blockLoading, setBlockLoading] = useState(false)
  const [minGrade, setMinGrade]         = useState(2.0)
  const [view,    setView]              = useState('3D')
  const [selected, setSelected]        = useState(null)

  // Ref always holds the latest stopes so hover/click closures never go stale
  const stopesRef = useRef(stopes)
  stopesRef.current = stopes

  // Track hovered stope + drag distance so we can detect a real click
  const hoveredRef  = useRef(null)
  const dragRef     = useRef(null)

  const showBlocks = displayMode === 'Ore Body' || displayMode === 'Both'
  const showStopes = displayMode === 'Stopes'   || displayMode === 'Both'

  // Fetch raw block model when ore body is needed
  useEffect(() => {
    if (!showBlocks) return
    setBlockLoading(true)
    fetch(`/api/blocks?min_grade=${minGrade}`)
      .then(r => r.json())
      .then(d => { setBlockData(d); setBlockLoading(false) })
      .catch(() => setBlockLoading(false))
  }, [showBlocks, minGrade])

  const mesh = useMemo(() => {
    if (!stopes || stopes.length === 0) return null
    return buildMesh(stopes)
  }, [stopes])

  const gradeRange = useMemo(() => {
    if (!stopes || stopes.length === 0) return { min: 0, max: 20 }
    const grades = stopes.map(s => s.avg_grade)
    return { min: Math.min(...grades), max: Math.max(...grades) }
  }, [stopes])

  if (!stopes || stopes.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">⛏</div>
        <div>Run optimization to visualize stopes</div>
      </div>
    )
  }

  // Build traces
  const traces = []

  // Trace 1: raw ore blocks (scatter3d)
  if (showBlocks && blockData) {
    traces.push({
      type: 'scatter3d',
      x: blockData.x,
      y: blockData.y,
      z: blockData.z,
      mode: 'markers',
      marker: {
        size: 2.5,
        color: blockData.grade,
        colorscale: GRADE_COLORSCALE,
        opacity: 0.35,
        showscale: false,
      },
      hovertemplate: 'Grade: %{marker.color:.2f} g/t<extra>Ore Block</extra>',
      name: 'Ore Body (raw blocks)',
    })
  }

  // Trace 2: stope boxes (mesh3d)
  if (showStopes) traces.push({
    type: 'mesh3d',
    x: mesh.x,
    y: mesh.y,
    z: mesh.z,
    i: mesh.i,
    j: mesh.j,
    k: mesh.k,
    intensity: mesh.intensity,
    cmin: gradeRange.min,
    cmax: gradeRange.max,
    colorscale: GRADE_COLORSCALE,
    showscale: true,
    colorbar: {
      title: { text: 'Grade (g/t)', font: { color: '#9ca3af', size: 11 } },
      tickfont: { color: '#9ca3af', size: 10, family: 'JetBrains Mono' },
      bgcolor: '#111827',
      bordercolor: '#1f2937',
      len: 0.7,
    },
    opacity: displayMode === 'Both' ? 0.45 : 0.82,
    hovertemplate: '%{text}<extra></extra>',
    text: mesh.text,
    flatshading: false,
    lighting: { ambient: 0.6, diffuse: 0.8, specular: 0.3, roughness: 0.5 },
    lightposition: { x: 1, y: 1, z: 2 },
    name: 'Economic Stopes',
  })

  const title = displayMode === 'Both'
    ? `OreVista — Ore Body vs ${stopes.length.toLocaleString()} Economic Stopes`
    : displayMode === 'Ore Body'
      ? `OreVista — Ore Body`
      : `OreVista — ${stopes.length.toLocaleString()} Economic Stopes`

  const layout = {
    paper_bgcolor: '#0a0e1a',
    plot_bgcolor:  '#0a0e1a',
    margin: { l: 0, r: 0, t: 40, b: 0 },
    title: {
      text: title,
      font: { color: '#f59e0b', size: 13, family: 'Inter' },
      x: 0.5,
    },
    scene: {
      xaxis: { title: 'Easting (m)',   gridcolor: '#1f2937', color: '#9ca3af', tickfont: { size: 9 } },
      yaxis: { title: 'Northing (m)',  gridcolor: '#1f2937', color: '#9ca3af', tickfont: { size: 9 } },
      zaxis: { title: 'Elevation (m)', gridcolor: '#1f2937', color: '#9ca3af', tickfont: { size: 9 } },
      bgcolor: '#0a0e1a',
      camera: CAMERAS[view],
      aspectmode: 'auto',
    },
    legend: {
      x: 0.01, y: 0.99,
      bgcolor: '#111827cc',
      bordercolor: '#1f2937',
      borderwidth: 1,
      font: { color: '#9ca3af', size: 10 },
    },
    showlegend: displayMode === 'Both',
  }

  return (
    <div
      style={{ position: 'relative', width: '100%', height: '100%' }}
      onPointerDown={e => { dragRef.current = { x: e.clientX, y: e.clientY } }}
      onPointerUp={e => {
        if (!dragRef.current) return
        const dx = e.clientX - dragRef.current.x
        const dy = e.clientY - dragRef.current.y
        dragRef.current = null
        if (Math.hypot(dx, dy) < 6 && hoveredRef.current) setSelected(hoveredRef.current)
      }}
    >
      {/* View preset buttons */}
      <div style={{
        position: 'absolute', top: 8, right: 8, zIndex: 10,
        display: 'flex', gap: 4,
      }}>
        {Object.keys(CAMERAS).map(v => (
          <button
            key={v}
            onClick={() => setView(v)}
            style={{
              background: view === v ? '#f59e0b' : '#111827cc',
              border: `1px solid ${view === v ? '#f59e0b' : '#1f2937'}`,
              borderRadius: 6,
              color: view === v ? '#0a0e1a' : '#9ca3af',
              fontSize: '0.68rem', fontWeight: view === v ? 700 : 400,
              padding: '4px 8px', cursor: 'pointer',
              fontFamily: 'Inter',
            }}
          >
            {v}
          </button>
        ))}
      </div>

      {/* Display mode toggle */}
      <div style={{
        position: 'absolute', top: 8, left: 8, zIndex: 10,
        display: 'flex', alignItems: 'center', gap: 6,
        background: '#111827cc', border: '1px solid #1f2937',
        borderRadius: 8, padding: '6px 10px',
      }}>
        {VIEW_MODES.map(mode => (
          <button
            key={mode}
            onClick={() => setDisplayMode(mode)}
            style={{
              background: displayMode === mode ? '#f59e0b' : 'transparent',
              border: `1px solid ${displayMode === mode ? '#f59e0b' : '#374151'}`,
              borderRadius: 5,
              color: displayMode === mode ? '#0a0e1a' : '#9ca3af',
              fontSize: '0.7rem', fontWeight: displayMode === mode ? 700 : 400,
              padding: '3px 9px', cursor: 'pointer', fontFamily: 'Inter',
            }}
          >
            {mode}
          </button>
        ))}

        {showBlocks && (
          <>
            <div style={{ width: 1, height: 16, background: '#1f2937' }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: '#9ca3af' }}>
              Min grade
              <input
                type="number"
                min={0} max={22} step={0.5}
                value={minGrade}
                onChange={e => setMinGrade(parseFloat(e.target.value) || 0)}
                style={{
                  width: 52, background: '#0a0e1a', border: '1px solid #1f2937',
                  borderRadius: 4, color: '#f59e0b', fontFamily: 'JetBrains Mono',
                  fontSize: '0.75rem', padding: '2px 5px',
                }}
              />
              <span style={{ color: '#6b7280' }}>g/t</span>
            </label>
            {blockLoading && <span className="spinner" style={{ width: 12, height: 12 }} />}
            {blockData && (
              <span style={{ fontSize: '0.68rem', color: '#6b7280', fontFamily: 'JetBrains Mono' }}>
                {blockData.count.toLocaleString()} blocks
              </span>
            )}
          </>
        )}
      </div>

      <Plot
        data={traces}
        layout={layout}
        config={{ displayModeBar: true, responsive: true, displaylogo: false }}
        style={{ width: '100%', height: '100%' }}
        useResizeHandler
        onHover={event => {
          const pt = event?.points?.[0]
          if (!pt || pt.data?.type !== 'mesh3d') { hoveredRef.current = null; return }
          const stopeIdx = Math.floor(pt.pointNumber / 8)
          hoveredRef.current = stopesRef.current?.[stopeIdx] ?? null
        }}
        onUnhover={() => { hoveredRef.current = null }}
      />

      {selected && createPortal(
        <StopDetailModal
          stope={selected}
          allStopes={stopes}
          onClose={() => setSelected(null)}
        />,
        document.body
      )}
    </div>
  )
}
