import React, { useState, useEffect } from 'react'
import ParameterPanel  from './components/ParameterPanel.jsx'
import StopViewer3D    from './components/StopViewer3D.jsx'
import ReportTable     from './components/ReportTable.jsx'
import ScenarioCompare from './components/ScenarioCompare.jsx'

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

const TABS = ['3D View', 'Report Table', 'Compare Scenarios']

export default function App() {
  const [tab,     setTab]     = useState(0)
  const [stopes,  setStopes]  = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [status,  setStatus]  = useState('loading')  // 'loading' | 'ready' | 'error'
  const [loadTime, setLoadTime] = useState(null)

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
          clearInterval(timer)
        } else {
          attempts++
          if (attempts > 60) { setStatus('error'); clearInterval(timer) }
        }
      } catch {
        attempts++
        if (attempts > 60) { setStatus('error'); clearInterval(timer) }
      }
    }
    const timer = setInterval(poll, 1000)
    poll()
    return () => clearInterval(timer)
  }, [])

  const handleRun = async (cutoff) => {
    setLoading(true)
    try {
      const res  = await fetch('/api/optimize', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ cutoff_grade: cutoff }),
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

  const handleDownloadDXF = async (cutoff) => {
    const cutoffVal = summary?.cutoff_grade_used ?? 10.0
    window.open(`/api/export/dxf?cutoff=${cutoffVal}`, '_blank')
  }

  const handleDownloadCSV = async () => {
    const cutoffVal = summary?.cutoff_grade_used ?? 10.0
    window.open(`/api/export/csv?cutoff=${cutoffVal}`, '_blank')
  }

  return (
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

        {/* Download buttons (shown after a run) */}
        {stopes && stopes.length > 0 && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={handleDownloadDXF}>
              ↓ DXF
            </button>
            <button className="btn btn-ghost btn-sm" onClick={handleDownloadCSV}>
              ↓ CSV
            </button>
          </div>
        )}

        <span className={`status-pill ${status}`}>
          {status === 'loading' && '⏳ Loading model…'}
          {status === 'ready'   && '✓ Model ready'}
          {status === 'error'   && '✗ Server error'}
        </span>
      </header>

      {/* Main layout */}
      <div className="main-content">
        {/* Sidebar — parameter panel */}
        <aside className="sidebar">
          <ParameterPanel
            onRun={handleRun}
            loading={loading || status === 'loading'}
            summary={summary}
            loadTime={loadTime}
          />
        </aside>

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
            {tab === 0 && <StopViewer3D stopes={stopes} />}
            {tab === 1 && <ReportTable stopes={stopes} summary={summary} />}
            {tab === 2 && <ScenarioCompare />}
          </div>
        </main>
      </div>
    </div>
  )
}
