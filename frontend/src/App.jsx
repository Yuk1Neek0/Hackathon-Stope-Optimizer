import { useState, useEffect, useRef, useCallback } from 'react'
import SplashScreen      from './components/SplashScreen.jsx'
import ParameterPanel    from './components/ParameterPanel.jsx'
import StopViewer3D      from './components/StopViewer3D.jsx'
import ReportTable       from './components/ReportTable.jsx'
import ScenarioCompare   from './components/ScenarioCompare.jsx'
import UploadPanel       from './components/UploadPanel.jsx'
import GradeTonnageCurve from './components/GradeTonnageCurve.jsx'
import PerformancePanel  from './components/PerformancePanel.jsx'
import HelpPanel         from './components/HelpPanel.jsx'

// SVG logo — diamond/ore crystal icon
const Logo = () => (
  <svg className="logo-icon" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <polygon points="16,3 29,12 24,29 8,29 3,12" stroke="#f59e0b" strokeWidth="1.5" fill="none"/>
    <polygon points="16,3 29,12 16,16" fill="#f59e0b" opacity="0.6"/>
    <polygon points="16,3 3,12 16,16" fill="#f59e0b" opacity="0.3"/>
    <polygon points="3,12 8,29 16,16" fill="#f59e0b" opacity="0.45"/>
    <polygon points="29,12 24,29 16,16" fill="#f59e0b" opacity="0.7"/>
    <polygon points="8,29 24,29 16,16" fill="#f59e0b" opacity="0.9"/>
  </svg>
)

const TABS = ['3D View', 'Report Table', 'Compare Scenarios', 'Grade–Tonnage', 'Performance']

const GOLD_FALLBACK_USD = 3300  // fallback if API unreachable

export default function App() {
  const [splash,    setSplash]    = useState(true)
  const [tab,       setTab]       = useState(0)
  const [stopes,    setStopes]    = useState(null)
  const [summary,   setSummary]   = useState(null)
  const [loading,   setLoading]   = useState(false)
  const [status,    setStatus]    = useState('loading')  // 'loading' | 'processing' | 'ready' | 'error'
  const [loadTime,  setLoadTime]  = useState(null)
  const [filename,  setFilename]  = useState(null)
  const [goldPrice, setGoldPrice] = useState(GOLD_FALLBACK_USD)
  const [showUpload, setShowUpload] = useState(false)
  const [showDxfUpload, setShowDxfUpload] = useState(false)
  const [showHelp,     setShowHelp]     = useState(false)
  const [showHelpMenu, setShowHelpMenu] = useState(false)
  const [helpSection,  setHelpSection]  = useState('intro')
  const [showAbout,    setShowAbout]    = useState(false)
  const [sidebarOpen,  setSidebarOpen]  = useState(true)
  const [summaryOpen,  setSummaryOpen]  = useState(true)
  const [summaryWidth, setSummaryWidth] = useState(340)
  const summaryWidthRef = useRef(340)
  const isDraggingRef   = useRef(false)
  const [dxfStatus,      setDxfStatus]      = useState(null)
  const [refStopes,      setRefStopes]      = useState([])
  const [loadedDatasets, setLoadedDatasets] = useState([])  // [{filename, label}]

  // Poll /api/status until model is loaded
  useEffect(() => {
    let attempts = 0
    const poll = async () => {
      try {
        const res  = await fetch('/api/status')
        const data = await res.json()
        if (data.loaded) {
          setStatus('ready')
          setLoadTime(data.load_time_s)
          if (data.filename) {
            setFilename(data.filename)
            setLoadedDatasets(prev =>
              prev.find(d => d.filename === data.filename) ? prev : [...prev, { filename: data.filename }]
            )
          }
          clearInterval(timer)
        } else if (data.processing) {
          setStatus('processing')
          attempts = 0  // reset timeout while actively processing
        } else {
          // Not loaded and not processing — waiting for upload
          setStatus('waiting')
        }
      } catch {
        attempts++
        if (attempts > 10) { setStatus('error'); clearInterval(timer) }
      }
    }
    const timer = setInterval(poll, 1000)
    poll()
    return () => clearInterval(timer)
  }, [])

  // Switch active dataset (called by dropdown or after upload)
  const switchDataset = (fname) => {
    setStatus('processing')
    setStopes(null)
    setSummary(null)
    setFilename(fname)
    let attempts = 0
    const timer = setInterval(async () => {
      try {
        const res  = await fetch('/api/status')
        const data = await res.json()
        if (data.loaded) { setStatus('ready'); setLoadTime(data.load_time_s); clearInterval(timer) }
        else { attempts++; if (attempts > 120) { setStatus('error'); clearInterval(timer) } }
      } catch { attempts++ }
    }, 500)
  }

  // After upload completes — keep window open, add to dataset list, auto-switch
  const handleUploaded = (uploadResult) => {
    const fname = uploadResult.filename
    setLoadedDatasets(prev =>
      prev.find(d => d.filename === fname) ? prev : [...prev, { filename: fname }]
    )
    switchDataset(fname)
  }

  // Fetch live gold spot price via backend proxy (avoids browser CORS)
  useEffect(() => {
    const fetchGold = async () => {
      try {
        const r = await fetch('/api/gold-price')
        const d = await r.json()
        if (d.price && d.price > 100) {
          console.log('[gold] live price:', d.price, 'via', d.source)
          setGoldPrice(Math.round(d.price))
        }
      } catch (e) {
        console.warn('[gold] fetch failed, keeping current value', e)
      }
    }
    fetchGold()
    const timer = setInterval(fetchGold, 5 * 60 * 1000)
    return () => clearInterval(timer)
  }, [])

  const handleRun = async (cutoff, pillarBlocks = 1, zStart = null, economics = null) => {
    setLoading(true)
    try {
      const body = { cutoff_grade: cutoff, pillar_blocks: pillarBlocks }
      if (zStart !== null) body.z_start = zStart
      if (economics !== null) body.economics = economics
      const res  = await fetch('/api/optimize', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      })
      const data = await res.json()
      setStopes(data.stopes)
      setSummary(data.summary)
      setTab(0)  // jump to 3D view
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const handleUploadDxf = async (file) => {
    if (!file) return
    setDxfStatus('uploading')
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/upload/dxf', { method: 'POST', body: form })
      if (!res.ok) throw new Error('Upload failed')
      const data = await res.json()
      console.log('[DXF upload] parsed stopes:', data.stopes?.length ?? 0, data)
      if (data.stopes?.length) setRefStopes(data.stopes)
      setDxfStatus('done')
      setTimeout(() => { setShowDxfUpload(false); setDxfStatus(null) }, 1800)
    } catch {
      setDxfStatus('error')
    }
  }

  const handleDownloadDXF = () => {
    const cutoffVal = summary?.cutoff_grade_used ?? 10.0
    window.open(`/api/export/dxf?cutoff=${cutoffVal}`, '_blank')
  }

  const handleDownloadCSV = async () => {
    const cutoffVal = summary?.cutoff_grade_used ?? 10.0
    window.open(`/api/export/csv?cutoff=${cutoffVal}`, '_blank')
  }

  return (
    <>
    {splash && <SplashScreen onDone={() => setSplash(false)} />}
    <div className="app-shell">
      {/* Top bar */}
      <header className="topbar">
        <div className="topbar-logo">
          <Logo />
          <div>
            <div className="topbar-title">OreVista</div>
            <div className="topbar-tagline">See Your Gold. Mine Smarter.</div>
          </div>
        </div>
        <div className="topbar-spacer" />

        {/* Help button + dropdown */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setShowHelpMenu(v => !v)}
            onMouseEnter={e => { e.currentTarget.style.background = '#f59e0b22'; e.currentTarget.style.color = '#f59e0b' }}
            onMouseLeave={e => { e.currentTarget.style.background = showHelpMenu ? '#f59e0b22' : 'transparent'; e.currentTarget.style.color = showHelpMenu ? '#f59e0b' : '#9ca3af' }}
            style={{
              background: showHelpMenu ? '#f59e0b22' : 'transparent',
              border: `1px solid ${showHelpMenu ? '#f59e0b' : '#374151'}`, borderRadius: 6,
              color: showHelpMenu ? '#f59e0b' : '#9ca3af', fontWeight: 600, fontSize: '0.75rem',
              padding: '5px 12px', cursor: 'pointer', fontFamily: 'Inter, sans-serif',
              letterSpacing: '0.02em', transition: 'background 0.15s, color 0.15s, border-color 0.15s',
            }}
          >
            Help
          </button>

          {showHelpMenu && (
            <>
              {/* Click-outside overlay */}
              <div style={{ position: 'fixed', inset: 0, zIndex: 999 }} onClick={() => setShowHelpMenu(false)} />
              {/* Dropdown */}
              <div style={{
                position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 1000,
                background: '#1e1e1e', border: '1px solid #3d3d3d',
                borderRadius: 4, minWidth: 260,
                boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
                paddingTop: 4, paddingBottom: 4,
                fontFamily: 'Inter, sans-serif',
              }}>
                {[
                  [
                    { id: 'intro',     label: 'Welcome to OreVista' },
                    { id: 'workflow',  label: 'Typical Workflow' },
                  ],
                  [
                    { id: 'viewer',    label: '3D Viewer Controls' },
                    { id: 'cutoff',    label: 'Cutoff Grade Methods' },
                    { id: 'algorithm', label: 'Optimization Algorithm' },
                  ],
                  [
                    { id: 'params',    label: 'Economic Parameters' },
                    { id: 'csv',       label: 'CSV Block Model Format' },
                    { id: 'compare',   label: 'Compare Scenarios' },
                  ],
                  [
                    { id: 'tech',      label: 'Technology Stack' },
                  ],
                ].map((group, gi) => (
                  <div key={gi}>
                    {gi > 0 && <div style={{ height: 1, background: '#2d2d2d', margin: '4px 0' }} />}
                    {group.map(({ id, label }) => (
                      <button key={id}
                        onClick={() => { setHelpSection(id); setShowHelp(true); setShowHelpMenu(false) }}
                        onMouseEnter={e => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        style={{
                          display: 'block', width: '100%', textAlign: 'left',
                          padding: '6px 20px', background: 'transparent', border: 'none',
                          color: '#cccccc', fontSize: '0.82rem', cursor: 'pointer',
                          fontFamily: 'Inter, sans-serif',
                        }}
                      >{label}</button>
                    ))}
                  </div>
                ))}
                <div style={{ height: 1, background: '#2d2d2d', margin: '4px 0' }} />
                <button
                  onClick={() => { setShowAbout(true); setShowHelpMenu(false) }}
                  onMouseEnter={e => e.currentTarget.style.background = '#094771'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    padding: '6px 20px', background: 'transparent', border: 'none',
                    color: '#cccccc', fontSize: '0.82rem', cursor: 'pointer',
                    fontFamily: 'Inter, sans-serif',
                  }}
                >About OreVista</button>
              </div>
            </>
          )}
        </div>

        {/* Live gold price + NSV */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontSize: '0.75rem', lineHeight: 1.3, textAlign: 'right' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>Au spot</div>
            <div style={{ color: 'var(--primary)', fontFamily: 'var(--mono)', fontWeight: 600 }}>
              ${goldPrice.toLocaleString(undefined, { maximumFractionDigits: 0 })}/oz
            </div>
          </div>
          {summary && summary.total_gold_oz > 0 && (
            <div style={{ fontSize: '0.75rem', lineHeight: 1.3, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 12 }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>Total NSV</div>
              <div style={{ color: 'var(--accent)', fontFamily: 'var(--mono)', fontWeight: 600 }}>
                ${(summary.total_gold_oz * goldPrice / 1e6).toFixed(1)}M
              </div>
            </div>
          )}
        </div>


        {/* Upload buttons */}
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => setShowUpload(v => !v)}
          title="Upload a new block model CSV"
          style={{ fontSize: '0.75rem' }}
        >
          ↑ Upload CSV
        </button>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => { setShowDxfUpload(true); setDxfStatus(null) }}
          title="Upload a DXF constraint / boundary file"
          style={{ fontSize: '0.75rem' }}
        >
          ↑ Upload DXF
        </button>

        {/* Dataset selector */}
        {loadedDatasets.length > 0 ? (
          <select
            value={filename ?? ''}
            onChange={e => { if (e.target.value) switchDataset(e.target.value) }}
            style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 'var(--radius)', color: 'var(--text)',
              fontSize: '0.75rem', padding: '4px 8px', cursor: 'pointer',
              maxWidth: 220, fontFamily: 'var(--mono)',
            }}
          >
            {loadedDatasets.map(d => (
              <option key={d.filename} value={d.filename}>{d.filename}</option>
            ))}
          </select>
        ) : (
          <span className={`status-pill ${status}`}>
            {status === 'loading'    && '⏳ Loading model…'}
            {status === 'processing' && '⏳ Processing…'}
            {status === 'ready'      && `✓ ${filename ?? 'Model ready'}`}
            {status === 'waiting'    && '↑ Upload CSV to begin'}
            {status === 'error'      && '✗ Server error'}
          </span>
        )}
      </header>

      {/* Upload overlay */}
      {showUpload && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
          onClick={e => { if (e.target === e.currentTarget) setShowUpload(false) }}
        >
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius)', minWidth: 480, maxWidth: 560,
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>Upload Block Model</span>
              <button onClick={() => setShowUpload(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.1rem' }}>✕</button>
            </div>
            <UploadPanel onUploaded={handleUploaded} />
          </div>
        </div>
      )}

      {/* DXF Upload overlay */}
      {showDxfUpload && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
          onClick={e => { if (e.target === e.currentTarget) { setShowDxfUpload(false); setDxfStatus(null) } }}
        >
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius)', minWidth: 400, maxWidth: 480,
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>Upload DXF File</span>
              <button onClick={() => { setShowDxfUpload(false); setDxfStatus(null) }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.1rem' }}>✕</button>
            </div>
            <div style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Upload a DXF file containing pit limits, domain boundaries, or reference geometry to overlay on the 3D view.
              </p>
              <label style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                border: '2px dashed var(--border)', borderRadius: 8, padding: '24px 16px',
                cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.82rem',
                transition: 'border-color 0.15s',
              }}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); handleUploadDxf(e.dataTransfer.files[0]) }}
              >
                <span style={{ fontSize: '1.6rem' }}>📐</span>
                {dxfStatus === null    && <span>Drag &amp; drop a <strong>.dxf</strong> file here, or click to browse</span>}
                {dxfStatus === 'uploading' && <span style={{ color: 'var(--primary)' }}>Uploading…</span>}
                {dxfStatus === 'done'  && <span style={{ color: '#22c55e' }}>✓ DXF uploaded successfully</span>}
                {dxfStatus === 'error' && <span style={{ color: '#ef4444' }}>✗ Upload failed — check file format</span>}
                <input type="file" accept=".dxf" style={{ display: 'none' }}
                  onChange={e => handleUploadDxf(e.target.files[0])} />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Help modal */}
      {showHelp && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
          onClick={e => { if (e.target === e.currentTarget) setShowHelp(false) }}
        >
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            width: 'min(92vw, 960px)', height: 'min(88vh, 700px)',
            boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
            display: 'flex', flexDirection: 'column',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #2d2d2d', flexShrink: 0, background: '#1e1e1e' }}>
              <span style={{ fontWeight: 600, fontSize: '0.82rem', color: '#cccccc', fontFamily: 'Inter', letterSpacing: '0.02em' }}>Help</span>
              <button onClick={() => setShowHelp(false)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: '1.1rem', lineHeight: 1 }}>✕</button>
            </div>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <HelpPanel initialSection={helpSection} />
            </div>
          </div>
        </div>
      )}

      {/* About modal */}
      {showAbout && (
        <div
          onClick={() => setShowAbout(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 2000,
            background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#1e1e1e', border: '1px solid #3d3d3d', borderRadius: 8,
              width: 360, boxShadow: '0 8px 40px rgba(0,0,0,0.7)',
              fontFamily: 'Inter, sans-serif', overflow: 'hidden',
            }}
          >
            {/* Title bar */}
            <div style={{
              background: '#2d2d2d', padding: '10px 16px',
              fontSize: '0.82rem', fontWeight: 600, color: '#cccccc',
              borderBottom: '1px solid #3d3d3d',
            }}>OreVista</div>

            {/* Content */}
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Logo + name */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <Logo />
                <div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#f3f4f6' }}>OreVista</div>
                  <div style={{ fontSize: '0.72rem', color: '#9ca3af' }}>Stope Shape Optimizer</div>
                </div>
              </div>

              {/* Info rows */}
              <div style={{ fontSize: '0.78rem', color: '#cccccc', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {[
                  ['Version',   '1.0.0'],
                  ['Platform',  'Windows x64'],
                  ['Backend',   'FastAPI + Python 3.11'],
                  ['Compute',   'Rust (PyO3) + NumPy'],
                  ['Renderer',  'React Three Fiber / Three.js'],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', gap: 8 }}>
                    <span style={{ color: '#6b7280', minWidth: 80 }}>{k}</span>
                    <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem' }}>{v}</span>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: '0.72rem', color: '#6b7280' }}>
                © 2026 OreVista. All rights reserved.
              </div>
            </div>

            {/* Footer buttons */}
            <div style={{
              padding: '10px 16px', borderTop: '1px solid #3d3d3d',
              display: 'flex', justifyContent: 'flex-end', gap: 8,
            }}>
              <button
                onClick={() => {
                  const text = ['OreVista', 'Version: 1.0.0', 'Platform: Windows x64', 'Backend: FastAPI + Python 3.11', 'Compute: Rust (PyO3) + NumPy', 'Renderer: React Three Fiber / Three.js', '© 2026 OreVista'].join('\n')
                  navigator.clipboard?.writeText(text)
                }}
                style={{
                  background: 'transparent', border: '1px solid #3d3d3d', borderRadius: 4,
                  color: '#cccccc', padding: '4px 16px', cursor: 'pointer', fontSize: '0.78rem',
                  fontFamily: 'Inter',
                }}
              >Copy</button>
              <button
                onClick={() => setShowAbout(false)}
                style={{
                  background: '#0e639c', border: '1px solid #1177bb', borderRadius: 4,
                  color: '#fff', padding: '4px 16px', cursor: 'pointer', fontSize: '0.78rem',
                  fontFamily: 'Inter',
                }}
              >OK</button>
            </div>
          </div>
        </div>
      )}

      {/* Main layout */}
      <div className="main-content">
        {/* Left sidebar — parameter panel */}
        <aside className="sidebar" style={{ width: sidebarOpen ? 300 : 0, padding: sidebarOpen ? 16 : 0 }}>
          <ParameterPanel
            onRun={handleRun}
            loading={loading || status === 'loading'}
            summary={null}
            loadTime={loadTime}
            goldPrice={goldPrice}
            modelStatus={status}
          />
        </aside>

        {/* Left sidebar toggle */}
        <button className="panel-toggle" onClick={() => setSidebarOpen(v => !v)} title={sidebarOpen ? 'Collapse parameters' : 'Expand parameters'}>
          {sidebarOpen ? '◀ PARAMS' : '▶ PARAMS'}
        </button>

        {/* Content pane with tabs */}
        <main className="main-panel">
          <div className="tab-bar">
            {TABS.map((t, idx) => (
              <button
                key={t}
                className={`tab-btn ${tab === idx ? 'active' : ''}`}
                onClick={() => setTab(idx)}
              >
                {t}
                {idx === 0 && stopes && (
                  <span style={{ marginLeft: 6, fontSize: '0.7rem', color: 'var(--accent)' }}>
                    {stopes.length.toLocaleString()}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="tab-content">
            {tab === 0 && <StopViewer3D stopes={stopes} refStopes={refStopes} onDownloadDxf={stopes?.length ? handleDownloadDXF : null} />}
            {tab === 1 && <ReportTable stopes={stopes} summary={summary} onDownloadCsv={handleDownloadCSV} />}
            {tab === 2 && <ScenarioCompare goldPrice={goldPrice} />}
            {tab === 3 && <GradeTonnageCurve cutoff={summary?.cutoff_grade_used ?? 10} />}
            <div style={{ display: tab === 4 ? 'contents' : 'none' }}>
              <PerformancePanel visible={tab === 4} />
            </div>
          </div>
        </main>

        {/* Combined drag-resize + collapse bar — only on 3D View tab */}
        {summary && tab === 0 && (
          <div
            className={`summary-drag-bar${summaryOpen ? '' : ' collapsed'}`}
            title={summaryOpen ? 'Drag to resize · Click to collapse' : 'Click to expand results'}
            onMouseDown={e => {
              e.preventDefault()
              const startX = e.clientX
              const startW = summaryWidthRef.current
              let dragged = false
              const el = e.currentTarget
              el.classList.add('dragging')
              const onMove = ev => {
                const delta = startX - ev.clientX
                if (Math.abs(delta) > 4) dragged = true
                if (dragged) {
                  const w = Math.max(220, Math.min(700, startW + delta))
                  summaryWidthRef.current = w
                  setSummaryWidth(w)
                }
              }
              const onUp = () => {
                el.classList.remove('dragging')
                if (!dragged) setSummaryOpen(v => !v)
                window.removeEventListener('mousemove', onMove)
                window.removeEventListener('mouseup', onUp)
              }
              window.addEventListener('mousemove', onMove)
              window.addEventListener('mouseup', onUp)
            }}
          >
            <span>{summaryOpen ? '▶' : '◀'}</span>
            <span className="drag-bar-label">RESULTS</span>
          </div>
        )}

        {/* Right summary panel — only on 3D View tab */}
        {summary && tab === 0 && (
          <div className="summary-panel" style={{ width: summaryOpen ? summaryWidth : 0 }}>
            {summaryOpen && (
              <div style={{ padding: 12, minWidth: summaryWidth - 24, flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <span style={{ fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
                    Run Results
                  </span>
                  {summary.runtime_ms != null && (
                    <span className="runtime-badge">{summary.runtime_ms} ms</span>
                  )}
                </div>
                <div className="metric-grid">
                  {[
                    { label: 'Economic Stopes', value: summary.total_stopes?.toLocaleString(),                                    color: 'var(--text)' },
                    { label: 'Mining Levels',   value: summary.mining_levels,                                                      color: 'var(--text)' },
                    { label: 'Head Grade',       value: summary.avg_grade_gt?.toFixed(2) + ' g/t',                                 color: '#fbbf24' },
                    { label: 'Dilution',         value: (summary.overall_dilution_pct ?? 0).toFixed(1) + '%',                      color: '#f59e0b' },
                    { label: 'Contained Au',     value: (summary.total_gold_oz / 1000).toFixed(1) + ' koz',                       color: '#fbbf24' },
                    { label: 'Total Gold',       value: (summary.total_gold_oz * 31.1035 / 1000).toFixed(0) + ' kg',              color: '#fbbf24' },
                    { label: 'Recovered Au',     value: ((summary.total_recovered_oz ?? 0) / 1000).toFixed(1) + ' koz',           color: 'var(--accent)' },
                    { label: 'Ore Mined',        value: (summary.total_ore_tonnes / 1e6).toFixed(2) + ' Mt',                      color: 'var(--text)' },
                    { label: 'Avg NSR',          value: '$' + (summary.avg_nsr_per_t ?? 0).toFixed(0) + '/t',                     color: 'var(--accent)' },
                  ].map(({ label, value, color }) => (
                    <div key={label} className="metric">
                      <div className="metric-label">{label}</div>
                      <div className="metric-value" style={{ color, fontSize: '0.88rem' }}>{value}</div>
                    </div>
                  ))}
                  {summary.total_nsv_usd != null && (
                    <div className="metric" style={{ gridColumn: 'span 2' }}>
                      <div className="metric-label">Total NSR (net)</div>
                      <div className="metric-value" style={{ color: summary.total_nsv_usd >= 0 ? 'var(--accent)' : '#ef4444', fontSize: '0.95rem' }}>
                        ${(summary.total_nsv_usd / 1e6).toFixed(1)}M USD
                      </div>
                    </div>
                  )}
                  <div className="metric" style={{ gridColumn: 'span 2' }}>
                    <div className="metric-label">Gross Revenue @ ${goldPrice.toLocaleString()}/oz</div>
                    <div className="metric-value green" style={{ fontSize: '0.95rem' }}>
                      ${(summary.total_gold_oz * goldPrice / 1e6).toFixed(1)}M USD
                    </div>
                  </div>
                </div>
                {summary.level_elevations?.length > 0 && (
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontFamily: 'var(--mono)', marginTop: 4 }}>
                    Levels (m): {summary.level_elevations.slice(0, 4).join(', ')}
                    {summary.level_elevations.length > 4 && ` +${summary.level_elevations.length - 4} more`}
                  </div>
                )}
                {loadTime != null && (
                  <div style={{ fontSize: '0.6rem', color: '#374151', textAlign: 'center', marginTop: 4 }}>
                    Model loaded in {loadTime}s
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <footer style={{
        textAlign: 'center', padding: '6px 0', fontSize: '0.65rem',
        color: 'var(--text-muted)', borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
      }}>
        © 2026 OreVista. All rights reserved.
      </footer>
    </div>
    </>
  )
}
