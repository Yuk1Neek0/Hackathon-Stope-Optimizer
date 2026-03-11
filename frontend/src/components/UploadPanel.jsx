import { useState, useRef } from 'react'

export default function UploadPanel({ onUploaded }) {
  const [dragging,  setDragging]  = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error,     setError]     = useState(null)
  const inputRef = useRef()

  const handleFile = async (file) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Only CSV files are supported.')
      return
    }
    setError(null)
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res  = await fetch('/api/upload', { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Upload failed')
      onUploaded(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setUploading(false)
    }
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    handleFile(e.dataTransfer.files[0])
  }

  return (
    <div style={{ padding: '32px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>Load Block Model</div>
      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', maxWidth: 340 }}>
        Upload a CSV block model with columns: <span style={{ fontFamily: 'var(--mono)', color: 'var(--primary)' }}>XC, YC, ZC, AU, DENSITY</span>
      </div>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        style={{
          width: '100%', maxWidth: 400,
          border: `2px dashed ${dragging ? 'var(--primary)' : 'var(--border)'}`,
          borderRadius: 'var(--radius)',
          background: dragging ? 'rgba(245,158,11,0.06)' : 'var(--bg)',
          padding: '32px 16px',
          textAlign: 'center',
          cursor: 'pointer',
          transition: 'all 0.15s',
        }}
      >
        <div style={{ fontSize: '2rem', marginBottom: 8 }}>📂</div>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          {uploading
            ? <><span className="spinner" style={{ display: 'inline-block', marginRight: 6 }} /> Processing…</>
            : 'Drag & drop CSV here, or click to browse'
          }
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        style={{ display: 'none' }}
        onChange={e => handleFile(e.target.files[0])}
      />

      {error && (
        <div style={{
          background: '#2d0a0a', border: '1px solid #ef4444',
          borderRadius: 'var(--radius)', padding: '8px 12px',
          fontSize: '0.78rem', color: '#ef4444', maxWidth: 400, width: '100%',
        }}>
          ✗ {error}
        </div>
      )}

      <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textAlign: 'center', maxWidth: 360 }}>
        The hackathon dataset is pre-loaded on startup. Upload a new file to replace it.
      </div>
    </div>
  )
}
