import { useMemo, useState, useEffect, useRef } from 'react'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'
import { createPortal } from 'react-dom'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Html, GizmoHelper, GizmoViewport } from '@react-three/drei'
import * as THREE from 'three'
import StopDetailModal from './StopDetailModal.jsx'

// ── Grade → Three.js Color (green → amber → red) ─────────────────────────────
const C_LOW  = new THREE.Color('#10b981')
const C_MID  = new THREE.Color('#f59e0b')
const C_HIGH = new THREE.Color('#ef4444')

function gradeColor(grade, minG, maxG, out = new THREE.Color()) {
  const t = maxG > minG ? Math.max(0, Math.min(1, (grade - minG) / (maxG - minG))) : 0.5
  return t < 0.5
    ? out.lerpColors(C_LOW, C_MID, t * 2)
    : out.lerpColors(C_MID, C_HIGH, (t - 0.5) * 2)
}

// ── Reusable temporaries (avoid GC pressure) ──────────────────────────────────
const _mat = new THREE.Matrix4()
const _col = new THREE.Color()

// ── Instanced stope boxes ─────────────────────────────────────────────────────
function StopeMesh({ stopes, center, gradeRange, onHover, onSelect, opacity = 0.85 }) {
  const meshRef = useRef()

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh || !stopes.length) return

    stopes.forEach((s, i) => {
      // Map mining coords → Three.js: X=Easting, Y=Elevation(Z), Z=Northing(Y)
      const cx = (s.x_min + s.x_max) / 2 - center.x
      const cy = (s.z_min + s.z_max) / 2 - center.z
      const cz = (s.y_min + s.y_max) / 2 - center.y
      const sx = s.x_max - s.x_min
      const sy = s.z_max - s.z_min
      const sz = s.y_max - s.y_min

      _mat.makeScale(sx, sy, sz)
      _mat.setPosition(cx, cy, cz)
      mesh.setMatrixAt(i, _mat)

      gradeColor(s.avg_grade, gradeRange.min, gradeRange.max, _col)
      mesh.setColorAt(i, _col)
    })

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [stopes, center, gradeRange])

  return (
    <instancedMesh
      ref={meshRef}
      args={[null, null, stopes.length]}
      onPointerOver={e => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
        onHover(e.instanceId)
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
        onHover(null)
      }}
      onClick={e => {
        e.stopPropagation()
        onSelect(stopes[e.instanceId])
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial transparent opacity={opacity} />
    </instancedMesh>
  )
}

// ── Hovered stope wireframe highlight ─────────────────────────────────────────
function HoverHighlight({ stope, center }) {
  if (!stope) return null
  return (
    <mesh
      position={[
        (stope.x_min + stope.x_max) / 2 - center.x,
        (stope.z_min + stope.z_max) / 2 - center.z,
        (stope.y_min + stope.y_max) / 2 - center.y,
      ]}
      scale={[
        stope.x_max - stope.x_min + 1.5,
        stope.z_max - stope.z_min + 1.5,
        stope.y_max - stope.y_min + 1.5,
      ]}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.5} />
    </mesh>
  )
}

// ── Single reference stope — convex hull of actual vertices ──────────────────
function RefStope({ stope, center }) {
  const geo = useMemo(() => {
    // Mining coords → Three.js: X=Easting, Y=Elevation(Z), Z=Northing(Y)
    if (stope.vertices?.length >= 4) {
      const vecs = stope.vertices.map(([x, y, z]) =>
        new THREE.Vector3(x - center.x, z - center.z, y - center.y)
      )
      return new ConvexGeometry(vecs)
    }
    // Fallback: bounding box
    return new THREE.BoxGeometry(
      stope.x_max - stope.x_min,
      stope.z_max - stope.z_min,
      stope.y_max - stope.y_min,
    )
  }, [stope, center])

  useEffect(() => () => geo.dispose(), [geo])

  const pos = stope.vertices?.length >= 4
    ? [0, 0, 0]
    : [
        (stope.x_min + stope.x_max) / 2 - center.x,
        (stope.z_min + stope.z_max) / 2 - center.z,
        (stope.y_min + stope.y_max) / 2 - center.y,
      ]

  return (
    <mesh geometry={geo} position={pos} raycast={() => null}>
      <meshBasicMaterial color="#22d3ee" wireframe transparent opacity={0.7} />
    </mesh>
  )
}

// ── Reference stopes (from uploaded DXF) — cyan convex hull ──────────────────
function RefStopeMesh({ stopes, center }) {
  if (!stopes?.length) return null
  return stopes.map((s, i) => <RefStope key={i} stope={s} center={center} />)
}

// ── Ore block point cloud ─────────────────────────────────────────────────────
function OreBlocks({ blockData, center }) {
  const geo = useMemo(() => {
    const n = blockData.x.length
    // pos: interleave x/z/y directly into a new Float32Array (no .tolist() copy needed)
    const pos  = new Float32Array(n * 3)
    const cols = new Float32Array(n * 3)
    const grades = blockData.grade  // already Float32Array from binary fetch
    let minG = Infinity, maxG = -Infinity
    for (let i = 0; i < n; i++) { if (grades[i] < minG) minG = grades[i]; if (grades[i] > maxG) maxG = grades[i] }
    const col = new THREE.Color()
    const cx = center.x, cy = center.y, cz = center.z
    const bx = blockData.x, by = blockData.y, bz = blockData.z
    for (let i = 0; i < n; i++) {
      pos[i*3]   = bx[i] - cx
      pos[i*3+1] = bz[i] - cz   // elevation → Y
      pos[i*3+2] = by[i] - cy   // northing → Z
      gradeColor(grades[i], minG, maxG, col)
      cols[i*3] = col.r; cols[i*3+1] = col.g; cols[i*3+2] = col.b
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color',    new THREE.BufferAttribute(cols, 3))
    g.computeBoundingSphere()
    return g
  }, [blockData, center])

  return (
    <points geometry={geo}>
      <pointsMaterial size={3} vertexColors transparent opacity={0.5} sizeAttenuation={false} />
    </points>
  )
}

// ── Camera preset controller ──────────────────────────────────────────────────
const PRESETS = {
  '3D':            { pos: r => [r*0.9, r*0.6, r*0.9], up: [0, 1, 0] },
  'Long Section':  { pos: r => [0,     r*0.05, r*2  ], up: [0, 1, 0] },
  'Plan View':     { pos: r => [0,     r*2,    0.01 ], up: [0, 0, -1] },
  'Cross Section': { pos: r => [r*2,   r*0.05, 0    ], up: [0, 1, 0] },
}

function CameraController({ view, radius, ctrlRef }) {
  const { camera } = useThree()

  useEffect(() => {
    const preset = PRESETS[view] ?? PRESETS['3D']
    const [x, y, z] = preset.pos(radius)
    camera.position.set(x, y, z)
    camera.up.set(...preset.up)
    camera.lookAt(0, 0, 0)
    camera.near = radius * 0.001
    camera.far  = radius * 20
    camera.updateProjectionMatrix()
    if (ctrlRef.current) {
      ctrlRef.current.target.set(0, 0, 0)
      ctrlRef.current.update()
    }
  }, [view, radius])

  return null
}

// ── Axis labels overlay ───────────────────────────────────────────────────────
function AxisLabels({ radius }) {
  return (
    <>
      <Html position={[radius, 0, 0]} center style={{ pointerEvents: 'none' }}>
        <span style={{ color: '#ef4444', fontSize: '0.6rem', fontFamily: 'JetBrains Mono', fontWeight: 700 }}>E →</span>
      </Html>
      <Html position={[0, 0, radius]} center style={{ pointerEvents: 'none' }}>
        <span style={{ color: '#60a5fa', fontSize: '0.6rem', fontFamily: 'JetBrains Mono', fontWeight: 700 }}>N →</span>
      </Html>
      <Html position={[0, radius * 0.7, 0]} center style={{ pointerEvents: 'none' }}>
        <span style={{ color: '#4ade80', fontSize: '0.6rem', fontFamily: 'JetBrains Mono', fontWeight: 700 }}>↑ Z (RL)</span>
      </Html>
    </>
  )
}

// ── Camera capture — exposes live camera to outside Canvas ────────────────────
function CameraCapture({ cameraRef }) {
  const { camera } = useThree()
  useEffect(() => { cameraRef.current = camera })
  return null
}

// ── Main component ────────────────────────────────────────────────────────────
export default function StopViewer3D({ stopes, refStopes = [], onDownloadDxf }) {
  const [showStopes,   setShowStopes]   = useState(true)
  const [stopeOpacity, setStopeOpacity] = useState(0.85)
  const [showBlocks,   setShowBlocks]   = useState(false)
  const [blockData,    setBlockData]    = useState(null)
  const [blockLoading, setBlockLoading] = useState(false)
  const [blockError,   setBlockError]   = useState(null)
  const [minGrade,     setMinGrade]     = useState(0.5)
  const [view,         setView]         = useState('3D')
  const [showDxf,      setShowDxf]      = useState(true)
  const [hovered,      setHovered]      = useState(null)
  const [selected,     setSelected]     = useState(null)
  const [snipMode,       setSnipMode]       = useState(false)
  const [snipFilter,     setSnipFilter]     = useState(null)
  const [snipDrag,       setSnipDrag]       = useState(null)
  const [snipRect,       setSnipRect]       = useState(null)
  const [shotMode,       setShotMode]       = useState(false)  // screenshot area select
  const [shotDrag,       setShotDrag]       = useState(null)
  const [shotRect,       setShotRect]       = useState(null)
  const [previewImg,     setPreviewImg]     = useState(null)   // data URL for preview modal
  const ctrlRef      = useRef()
  const containerRef = useRef()
  const cameraRef    = useRef()

  useEffect(() => {
    if (!showBlocks) return
    setBlockLoading(true)
    setBlockError(null)
    // Fetch binary buffer (50k × 4 floats × 4 bytes ≈ 800 KB vs ~15 MB JSON)
    Promise.all([
      fetch(`/api/blocks?min_grade=${minGrade}`).then(r => r.arrayBuffer()),
      fetch(`/api/blocks/bounds?min_grade=${minGrade}`).then(r => r.json()),
    ]).then(([buf, bounds]) => {
      const i32 = new Int32Array(buf, 0, 3)
      const total    = i32[0]
      const rendered = i32[1]
      const byteOff  = 12  // 3 × int32
      const x = new Float32Array(buf, byteOff,                    rendered)
      const y = new Float32Array(buf, byteOff + rendered * 4,     rendered)
      const z = new Float32Array(buf, byteOff + rendered * 4 * 2, rendered)
      const g = new Float32Array(buf, byteOff + rendered * 4 * 3, rendered)
      setBlockData({ x, y, z, grade: g, count: total, rendered, ...bounds })
      setBlockLoading(false)
    }).catch(e => { setBlockError(e.message); setBlockLoading(false) })
  }, [showBlocks, minGrade])

  // Scene geometry — center and scale from stope bounds, with block data fallback
  const scene = useMemo(() => {
    let xMin=Infinity, xMax=-Infinity
    let yMin=Infinity, yMax=-Infinity
    let zMin=Infinity, zMax=-Infinity

    ;[...(stopes ?? []), ...(refStopes ?? [])].forEach(s => {
      if (s.x_min < xMin) xMin = s.x_min; if (s.x_max > xMax) xMax = s.x_max
      if (s.y_min < yMin) yMin = s.y_min; if (s.y_max > yMax) yMax = s.y_max
      if (s.z_min < zMin) zMin = s.z_min; if (s.z_max > zMax) zMax = s.z_max
    })

    // When no stopes loaded yet, derive bounds from block data so camera is positioned correctly
    if (xMin === Infinity && blockData) {
      xMin = blockData.x_min; xMax = blockData.x_max
      yMin = blockData.y_min; yMax = blockData.y_max
      zMin = blockData.z_min; zMax = blockData.z_max
    }

    if (xMin === Infinity) return { center: { x: 0, y: 0, z: 0 }, radius: 100, gridY: -50 }

    const cx = (xMin + xMax) / 2
    const cy = (yMin + yMax) / 2
    const cz = (zMin + zMax) / 2
    const r  = Math.max(xMax - xMin, yMax - yMin, zMax - zMin) * 0.75
    return {
      center: { x: cx, y: cy, z: cz },
      radius: Math.max(r, 50),
      gridY:  zMin - cz - 5,
    }
  }, [stopes, refStopes, blockData])

  const gradeRange = useMemo(() => {
    if (!stopes || !stopes.length) return { min: 0, max: 20 }
    let minG = Infinity, maxG = -Infinity
    stopes.forEach(s => { if (s.avg_grade < minG) minG = s.avg_grade; if (s.avg_grade > maxG) maxG = s.avg_grade })
    return { min: minG, max: maxG }
  }, [stopes])

  const filteredStopes = useMemo(() => {
    if (!stopes?.length || !snipFilter) return stopes
    const ids = new Set(snipFilter)
    return stopes.filter(s => ids.has(s.stope_id))
  }, [stopes, snipFilter])

  const hoveredStope = hovered !== null ? filteredStopes?.[hovered] : null

  // If no stopes AND not in Ore Body mode, show empty state
  if ((!stopes || !stopes.length) && !showBlocks && !refStopes?.length) {
    return (
      <div className="empty-state">
        <div className="empty-icon">⛏</div>
        <div>Run optimization to visualize stopes</div>
      </div>
    )
  }

  const handleSnipMouseDown = e => {
    if (!snipMode && !shotMode) return
    const rect = containerRef.current.getBoundingClientRect()
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    if (snipMode) { setSnipDrag(pt); setSnipRect(null) }
    if (shotMode) { setShotDrag(pt); setShotRect(null) }
  }
  const handleSnipMouseMove = e => {
    const rect = containerRef.current.getBoundingClientRect()
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    if (snipMode && snipDrag) setSnipRect({ x1: snipDrag.x, y1: snipDrag.y, x2: pt.x, y2: pt.y })
    if (shotMode && shotDrag) setShotRect({ x1: shotDrag.x, y1: shotDrag.y, x2: pt.x, y2: pt.y })
  }
  const handleSnipMouseUp = () => {
    if (snipMode && snipDrag) {
      if (snipRect && cameraRef.current && stopes?.length && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        const xMin = Math.min(snipRect.x1, snipRect.x2)
        const xMax = Math.max(snipRect.x1, snipRect.x2)
        const yMin = Math.min(snipRect.y1, snipRect.y2)
        const yMax = Math.max(snipRect.y1, snipRect.y2)
        if (xMax - xMin > 5 && yMax - yMin > 5) {
          const cam = cameraRef.current
          const ids = stopes.filter(s => {
            const cx3 = (s.x_min + s.x_max) / 2 - scene.center.x
            const cy3 = (s.z_min + s.z_max) / 2 - scene.center.z
            const cz3 = (s.y_min + s.y_max) / 2 - scene.center.y
            const vec = new THREE.Vector3(cx3, cy3, cz3).project(cam)
            const px = (vec.x + 1) / 2 * rect.width
            const py = (-vec.y + 1) / 2 * rect.height
            return px >= xMin && px <= xMax && py >= yMin && py <= yMax
          }).map(s => s.stope_id)
          setSnipFilter(ids.length ? ids : null)
        }
      }
      setSnipDrag(null); setSnipRect(null); setSnipMode(false)
    }
    if (shotMode && shotDrag) {
      if (shotRect && containerRef.current) {
        const xMin = Math.min(shotRect.x1, shotRect.x2)
        const xMax = Math.max(shotRect.x1, shotRect.x2)
        const yMin = Math.min(shotRect.y1, shotRect.y2)
        const yMax = Math.max(shotRect.y1, shotRect.y2)
        const w = xMax - xMin, h = yMax - yMin
        const canvas = containerRef.current.querySelector('canvas')
        if (canvas && w > 5 && h > 5) {
          const dpr = canvas.width / containerRef.current.getBoundingClientRect().width
          const crop = document.createElement('canvas')
          crop.width = w * dpr; crop.height = h * dpr
          crop.getContext('2d').drawImage(canvas, xMin * dpr, yMin * dpr, w * dpr, h * dpr, 0, 0, crop.width, crop.height)
          setPreviewImg(crop.toDataURL('image/png'))
        }
      }
      setShotDrag(null); setShotRect(null); setShotMode(false)
    }
  }

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', cursor: (snipMode || shotMode) ? 'crosshair' : 'default' }}
      onMouseDown={handleSnipMouseDown}
      onMouseMove={handleSnipMouseMove}
      onMouseUp={handleSnipMouseUp}
    >

      {/* ── Display toggles (top-left) ── */}
      <div style={{
        position: 'absolute', top: 8, left: 8, zIndex: 10,
        display: 'flex', alignItems: 'center', gap: 6,
        background: '#111827cc', border: '1px solid #1f2937',
        borderRadius: 8, padding: '6px 10px', backdropFilter: 'blur(4px)',
      }}>
        {/* Stopes toggle */}
        {stopes?.length > 0 && (
          <>
            <button
              className="view-btn"
              title={showStopes ? 'Hide optimized stopes' : 'Show optimized stopes'}
              onClick={() => setShowStopes(v => !v)} style={{
              background: showStopes ? '#f59e0b22' : 'transparent',
              border: `1px solid ${showStopes ? '#f59e0b' : '#374151'}`,
              borderRadius: 5, color: showStopes ? '#f59e0b' : '#6b7280',
              fontSize: '0.7rem', fontWeight: showStopes ? 700 : 400,
              padding: '3px 9px', cursor: 'pointer', fontFamily: 'Inter',
            }}>Stopes</button>
            {showStopes && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: '#9ca3af' }}
                title="Adjust stope box opacity">
                <input
                  type="range" min={0.05} max={1} step={0.05} value={stopeOpacity}
                  onChange={e => setStopeOpacity(parseFloat(e.target.value))}
                  style={{ width: 60, accentColor: '#f59e0b', cursor: 'pointer' }}
                />
                <span style={{ color: '#f59e0b', fontFamily: 'JetBrains Mono', minWidth: 26, textAlign: 'right' }}>
                  {Math.round(stopeOpacity * 100)}%
                </span>
              </label>
            )}
          </>
        )}

        {/* Ore Body toggle */}
        <button
          className="view-btn"
          title={showBlocks ? 'Hide ore body block model' : 'Show ore body block model (coloured by grade)'}
          onClick={() => setShowBlocks(v => !v)} style={{
          background: showBlocks ? '#f59e0b22' : 'transparent',
          border: `1px solid ${showBlocks ? '#f59e0b' : '#374151'}`,
          borderRadius: 5, color: showBlocks ? '#f59e0b' : '#6b7280',
          fontSize: '0.7rem', fontWeight: showBlocks ? 700 : 400,
          padding: '3px 9px', cursor: 'pointer', fontFamily: 'Inter',
        }}>Ore Body</button>

        {/* Imported DXF toggle */}
        {refStopes?.length > 0 && (
          <>
            <div style={{ width: 1, height: 16, background: '#1f2937' }} />
            <button
              className="view-btn"
              title={showDxf ? 'Hide imported DXF reference geometry' : 'Show imported DXF reference geometry'}
              onClick={() => setShowDxf(v => !v)} style={{
              background: showDxf ? '#22d3ee22' : 'transparent',
              border: `1px solid ${showDxf ? '#22d3ee' : '#374151'}`,
              borderRadius: 5, color: showDxf ? '#22d3ee' : '#6b7280',
              fontSize: '0.7rem', fontWeight: showDxf ? 700 : 400,
              padding: '3px 9px', cursor: 'pointer', fontFamily: 'Inter',
            }}>Imported DXF</button>
          </>
        )}

        {/* Snip Area Filter */}
        {stopes?.length > 0 && (
          <>
            <div style={{ width: 1, height: 16, background: '#1f2937' }} />
            <button
              className="view-btn"
              title={snipFilter ? 'Clear area filter — show all stopes' : snipMode ? 'Drawing selection… release to filter' : 'Drag a rectangle to filter visible stopes by area'}
              onClick={() => {
              if (snipFilter) { setSnipFilter(null); setSnipMode(false) }
              else setSnipMode(v => !v)
            }} style={{
              background: (snipMode || snipFilter) ? '#f59e0b22' : 'transparent',
              border: `1px solid ${(snipMode || snipFilter) ? '#f59e0b' : '#374151'}`,
              borderRadius: 5, color: (snipMode || snipFilter) ? '#f59e0b' : '#6b7280',
              fontSize: '0.7rem', fontWeight: (snipMode || snipFilter) ? 700 : 400,
              padding: '3px 9px', cursor: 'pointer', fontFamily: 'Inter',
            }}>
              {snipMode ? '✂ Draw…' : snipFilter ? `✂ ${filteredStopes?.length} shown  ✕` : '✂ Snip'}
            </button>
          </>
        )}

        {showBlocks && (
          <>
            <div style={{ width: 1, height: 16, background: '#1f2937' }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: '#9ca3af' }}>
              Min grade
              <input
                type="number" min={0} max={22} step={0.5} value={minGrade}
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
                {blockData.rendered < blockData.count
                  ? `${blockData.rendered.toLocaleString()} / ${blockData.count.toLocaleString()} blocks (sampled)`
                  : `${blockData.count.toLocaleString()} blocks`}
              </span>
            )}
            {blockError && (
              <span style={{ fontSize: '0.68rem', color: '#ef4444', fontFamily: 'JetBrains Mono' }}>
                {blockError}
              </span>
            )}
          </>
        )}
      </div>

      {/* Snip instruction hint */}
      {snipMode && (
        <div style={{
          position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 20,
          background: '#f59e0b', border: '2px solid #fbbf24',
          borderRadius: 8, padding: '8px 20px',
          fontSize: '0.78rem', fontWeight: 700, color: '#000',
          pointerEvents: 'none', fontFamily: 'Inter',
          boxShadow: '0 0 24px #f59e0b88',
          letterSpacing: '0.02em',
          animation: 'snipPulse 1.2s ease-in-out infinite',
        }}>
          ✂ Click and drag to select an area — release to filter
        </div>
      )}

      {/* Snip selection rectangle overlay */}
      {snipRect && (
        <div style={{
          position: 'absolute',
          left: Math.min(snipRect.x1, snipRect.x2),
          top:  Math.min(snipRect.y1, snipRect.y2),
          width:  Math.abs(snipRect.x2 - snipRect.x1),
          height: Math.abs(snipRect.y2 - snipRect.y1),
          border: '2px dashed #f59e0b',
          background: '#f59e0b11',
          pointerEvents: 'none',
          zIndex: 20,
        }} />
      )}

      {/* Shot mode hint */}
      {shotMode && (
        <div style={{
          position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 20,
          background: '#f59e0b', border: '2px solid #fbbf24',
          borderRadius: 8, padding: '8px 20px',
          fontSize: '0.78rem', fontWeight: 700, color: '#000',
          pointerEvents: 'none', fontFamily: 'Inter',
          boxShadow: '0 0 24px #f59e0b88',
          letterSpacing: '0.02em',
          animation: 'snipPulse 1.2s ease-in-out infinite',
        }}>
          📷 Drag to select crop area — release to preview
        </div>
      )}

      {/* Screenshot selection rect overlay */}
      {shotRect && (
        <div style={{
          position: 'absolute',
          left: Math.min(shotRect.x1, shotRect.x2),
          top:  Math.min(shotRect.y1, shotRect.y2),
          width:  Math.abs(shotRect.x2 - shotRect.x1),
          height: Math.abs(shotRect.y2 - shotRect.y1),
          border: '2px dashed #f59e0b',
          background: '#f59e0b11',
          pointerEvents: 'none',
          zIndex: 20,
        }} />
      )}

      {/* ── Camera presets + screenshot (top-right) ── */}
      <div style={{
        position: 'absolute', top: 8, right: 8, zIndex: 10,
        display: 'flex', gap: 4,
      }}>
        {Object.entries({
          '3D':            'Perspective 3D view',
          'Long Section':  'Long section — looking North along strike',
          'Plan View':     'Plan view — looking straight down',
          'Cross Section': 'Cross section — looking East across strike',
        }).map(([v, hint]) => (
          <button key={v} className="view-btn" title={hint} onClick={() => setView(v)} style={{
            background: view === v ? '#f59e0b' : '#111827cc',
            border: `1px solid ${view === v ? '#f59e0b' : '#1f2937'}`,
            borderRadius: 6, color: view === v ? '#0a0e1a' : '#9ca3af',
            fontSize: '0.68rem', fontWeight: view === v ? 700 : 400,
            padding: '4px 8px', cursor: 'pointer', fontFamily: 'Inter',
            backdropFilter: 'blur(4px)',
          }}>
            {v}
          </button>
        ))}
        {onDownloadDxf && (
          <button
            className="view-btn"
            onClick={onDownloadDxf}
            title="Export stopes as DXF"
            style={{
              background: '#111827cc', border: '1px solid #1f2937',
              borderRadius: 6, color: '#9ca3af',
              fontSize: '0.68rem', padding: '4px 8px', cursor: 'pointer',
              fontFamily: 'Inter', backdropFilter: 'blur(4px)',
            }}
          >↓ DXF</button>
        )}
        {/* Screenshot — full window */}
        <button
          onClick={() => {
            const canvas = containerRef.current?.querySelector('canvas')
            if (!canvas) return
            setPreviewImg(canvas.toDataURL('image/png'))
          }}
          className="view-btn"
          title="Save full 3D view as PNG"
          style={{
            background: '#111827cc', border: '1px solid #1f2937',
            borderRadius: 6, color: '#9ca3af',
            fontSize: '0.68rem', padding: '4px 8px', cursor: 'pointer',
            fontFamily: 'Inter', backdropFilter: 'blur(4px)',
          }}
        >Screenshot</button>
        {/* Screenshot — area select */}
        <button
          onClick={() => setShotMode(v => !v)}
          className="view-btn"
          title={shotMode ? 'Cancel area screenshot' : 'Drag to screenshot a specific area'}
          style={{
            background: shotMode ? '#f59e0b22' : '#111827cc',
            border: `1px solid ${shotMode ? '#f59e0b' : '#1f2937'}`,
            borderRadius: 6, color: shotMode ? '#f59e0b' : '#9ca3af',
            fontSize: '0.68rem', padding: '4px 8px', cursor: 'pointer',
            fontFamily: 'Inter', backdropFilter: 'blur(4px)',
          }}
        >{shotMode ? '✂ Draw…' : '✂ Crop'}</button>
      </div>

      {/* ── Grade color bar (bottom-right) ── */}
      <div style={{
        position: 'absolute', bottom: 40, right: 16, zIndex: 10,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
      }}>
        <span style={{ fontSize: '0.58rem', color: '#9ca3af', fontFamily: 'JetBrains Mono' }}>
          {gradeRange.max.toFixed(1)}
        </span>
        <div style={{
          width: 10, height: 80,
          background: 'linear-gradient(to bottom, #ef4444, #f59e0b, #10b981)',
          borderRadius: 3, border: '1px solid #374151',
        }} />
        <span style={{ fontSize: '0.58rem', color: '#9ca3af', fontFamily: 'JetBrains Mono' }}>
          {gradeRange.min.toFixed(1)}
        </span>
        <span style={{ fontSize: '0.52rem', color: '#4b5563', marginTop: 1 }}>g/t Au</span>
      </div>

      {/* ── Stope count + instructions (bottom-left) ── */}
      <div style={{
        position: 'absolute', bottom: 8, left: 8, zIndex: 10,
        fontSize: '0.62rem', color: '#374151', fontFamily: 'JetBrains Mono',
        lineHeight: 1.5,
      }}>
        <div style={{ color: '#4b5563' }}>
          {(filteredStopes?.length ?? 0).toLocaleString()}{snipFilter ? ` / ${stopes?.length ?? 0}` : ''} stopes
          {hoveredStope && <span style={{ color: '#f59e0b' }}> · {hoveredStope.stope_id}</span>}
        </div>
        <div>Left drag: rotate · Right drag: pan · Scroll: zoom · Click: details</div>
      </div>

      {/* ── Three.js Canvas ── */}
      <Canvas
        style={{ width: '100%', height: '100%', background: '#060b14' }}
        camera={{ position: [scene.radius * 0.9, scene.radius * 0.6, scene.radius * 0.9], fov: 45 }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        {/* Lighting */}
        <ambientLight intensity={0.45} />
        <directionalLight position={[1, 2, 1.5]} intensity={0.9} castShadow={false} />
        <directionalLight position={[-1, 0.5, -1]} intensity={0.25} />

        {/* Expose camera to snip tool */}
        <CameraCapture cameraRef={cameraRef} />

        {/* Controls */}
        <OrbitControls ref={ctrlRef} makeDefault enableDamping dampingFactor={0.08} enabled={!snipMode && !shotMode} />
        <CameraController view={view} radius={scene.radius} ctrlRef={ctrlRef} />

        {/* Ground grid */}
        <gridHelper
          args={[scene.radius * 2.5, 24, '#1a2236', '#111827']}
          position={[0, scene.gridY, 0]}
        />

        {/* Axis labels */}
        <AxisLabels radius={scene.radius * 0.9} />

        {/* Stope instanced mesh */}
        {showStopes && filteredStopes?.length > 0 && (
          <StopeMesh
            stopes={filteredStopes}
            center={scene.center}
            gradeRange={gradeRange}
            onHover={setHovered}
            onSelect={setSelected}
            opacity={stopeOpacity}
          />
        )}

        {/* Reference stopes from uploaded DXF — cyan wireframe */}
        {showDxf && <RefStopeMesh stopes={refStopes} center={scene.center} />}

        {/* Hovered stope wireframe */}
        {showStopes && <HoverHighlight stope={hoveredStope} center={scene.center} />}

        {/* Ore block point cloud */}
        {showBlocks && blockData && (
          <OreBlocks blockData={blockData} center={scene.center} />
        )}

        {/* Hover tooltip */}
        {hoveredStope && (
          <Html
            position={[
              (hoveredStope.x_min + hoveredStope.x_max) / 2 - scene.center.x,
              hoveredStope.z_max - scene.center.z + scene.radius * 0.05,
              (hoveredStope.y_min + hoveredStope.y_max) / 2 - scene.center.y,
            ]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div style={{
              background: '#0d1117f0', border: '1px solid #f59e0b44',
              borderLeft: '2px solid #f59e0b',
              borderRadius: 6, padding: '7px 12px',
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: '0.68rem', color: '#e5e7eb',
              whiteSpace: 'nowrap', lineHeight: 1.7,
              boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
            }}>
              <div style={{ color: '#f59e0b', fontWeight: 700, marginBottom: 1 }}>
                {hoveredStope.stope_id}
              </div>
              <div>
                Grade: <span style={{ color: '#10b981' }}>
                  {(hoveredStope.head_grade ?? hoveredStope.avg_grade ?? 0).toFixed(2)} g/t
                </span>
              </div>
              {hoveredStope.nsv_usd != null && (
                <div>
                  NSR: <span style={{ color: '#4ade80' }}>
                    ${((hoveredStope.nsv_usd) / 1000).toFixed(0)}k
                  </span>
                </div>
              )}
              {hoveredStope.contained_oz != null && (
                <div>
                  Au: <span style={{ color: '#f59e0b' }}>
                    {hoveredStope.contained_oz.toFixed(0)} oz
                  </span>
                </div>
              )}
              <div style={{ color: '#4b5563', fontSize: '0.6rem', marginTop: 2 }}>
                Click to view full details ↗
              </div>
            </div>
          </Html>
        )}

        {/* Orientation gizmo (bottom-left of canvas) */}
        <GizmoHelper alignment="bottom-left" margin={[70, 70]}>
          <GizmoViewport
            axisColors={['#ef4444', '#4ade80', '#60a5fa']}
            labels={['X', 'Z', 'Y']}
            labelColor="#9ca3af"
          />
        </GizmoHelper>
      </Canvas>

      {/* Stope detail modal */}
      {selected && createPortal(
        <StopDetailModal
          stope={selected}
          allStopes={stopes}
          onClose={() => setSelected(null)}
        />,
        document.body
      )}

      {/* Screenshot preview modal */}
      {previewImg && createPortal(
        <div
          onClick={() => setPreviewImg(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9000,
            background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#111827', border: '1px solid #1f2937', borderRadius: 10,
              padding: 20, display: 'flex', flexDirection: 'column', gap: 14,
              maxWidth: '90vw', maxHeight: '90vh',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f3f4f6', fontFamily: 'Inter' }}>
              Screenshot Preview
            </div>
            <img
              src={previewImg}
              alt="preview"
              style={{ maxWidth: '80vw', maxHeight: '70vh', borderRadius: 6, border: '1px solid #1f2937', objectFit: 'contain' }}
            />
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setPreviewImg(null)}
                style={{
                  background: 'transparent', border: '1px solid #374151', borderRadius: 6,
                  color: '#9ca3af', padding: '6px 18px', cursor: 'pointer', fontSize: '0.75rem', fontFamily: 'Inter',
                }}
              >Cancel</button>
              <button
                onClick={() => {
                  const link = document.createElement('a')
                  link.download = 'stope-view.png'
                  link.href = previewImg
                  link.click()
                  setPreviewImg(null)
                }}
                style={{
                  background: '#f59e0b', border: 'none', borderRadius: 6,
                  color: '#000', padding: '6px 18px', cursor: 'pointer', fontSize: '0.75rem',
                  fontWeight: 700, fontFamily: 'Inter',
                }}
              >Download</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
