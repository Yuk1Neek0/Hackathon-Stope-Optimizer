import { useState, useRef, useEffect, useCallback } from 'react'

// Upload one file via XHR with progress callback
function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/upload')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.upload.onload = () => onProgress(100)
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText)
        if (xhr.status >= 400) reject(new Error(data.detail || 'Upload failed'))
        else resolve(data)
      } catch (e) { reject(e) }
    }
    xhr.onerror = () => reject(new Error('Network error'))
    xhr.send(form)
  })
}

export default function UploadPanel({ onUploaded }) {
  const [dragging, setDragging] = useState(false)
  const [models,   setModels]   = useState([])
  const [loading,  setLoading]  = useState(null)   // preload filename

  // Queue: array of { id, name, status, progress, error }
  // status: 'queued' | 'uploading' | 'processing' | 'done' | 'error'
  const [queue,    setQueue]    = useState([])
  const processingRef = useRef(false)
  const queueRef      = useRef([])
  const inputRef      = useRef()
  const idRef         = useRef(0)

  useEffect(() => {
    fetch('/api/available-models')
      .then(r => r.json())
      .then(d => setModels(d.models || []))
      .catch(() => {})
  }, [])

  const updateItem = useCallback((id, patch) => {
    setQueue(q => q.map(item => item.id === id ? { ...item, ...patch } : item))
    queueRef.current = queueRef.current.map(item => item.id === id ? { ...item, ...patch } : item)
  }, [])

  const processQueue = useCallback(async () => {
    if (processingRef.current) return
    processingRef.current = true

    while (true) {
      const next = queueRef.current.find(i => i.status === 'queued')
      if (!next) break

      updateItem(next.id, { status: 'uploading', progress: 0 })

      try {
        const data = await uploadFile(next.file, (pct) => {
          updateItem(next.id, {
            progress: pct,
            status: pct === 100 ? 'processing' : 'uploading',
          })
        })
        updateItem(next.id, { status: 'done', progress: 100 })
        onUploaded(data)
        await new Promise(r => setTimeout(r, 800)) // brief pause so user sees "done"
      } catch (e) {
        updateItem(next.id, { status: 'error', error: e.message })
      }
    }

    processingRef.current = false
  }, [updateItem, onUploaded])

  const enqueue = useCallback((files) => {
    const newItems = Array.from(files)
      .filter(f => f.name.toLowerCase().endsWith('.csv'))
      .map(f => {
        const id = ++idRef.current
        return { id, name: f.name, file: f, status: 'queued', progress: 0, error: null }
      })
    if (!newItems.length) return
    queueRef.current = [...queueRef.current, ...newItems]
    setQueue(q => [...q, ...newItems])
    processQueue()
  }, [processQueue])

  const removeItem = (id) => {
    queueRef.current = queueRef.current.filter(i => i.id !== id)
    setQueue(q => q.filter(i => i.id !== id))
  }

  const handlePreload = async (filename) => {
    setLoading(filename)
    let fakeP = 0
    const tick = setInterval(() => {
      fakeP = Math.min(fakeP + Math.random() * 8, 90)
      setLoading(f => f)  // trigger re-render
      fakeP = Math.round(fakeP)
    }, 300)
    // store fake progress separately
    setQueue(q => [...q, { id: ++idRef.current, name: filename, file: null, status: 'processing', progress: 0, error: null, _preload: true }])
    const itemId = idRef.current
    queueRef.current.push({ id: itemId, name: filename, file: null, status: 'processing', progress: 0, error: null, _preload: true })

    const fakeTick = setInterval(() => {
      fakeP = Math.min(fakeP + Math.random() * 8, 90)
      updateItem(itemId, { progress: Math.round(fakeP) })
    }, 300)

    try {
      const res  = await fetch('/api/preload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Preload failed')
      clearInterval(fakeTick)
      updateItem(itemId, { status: 'done', progress: 100 })
      await new Promise(r => setTimeout(r, 600))
      onUploaded(data)
      removeItem(itemId)
    } catch (e) {
      clearInterval(fakeTick)
      updateItem(itemId, { status: 'error', error: e.message })
    } finally {
      clearInterval(tick)
      setLoading(null)
    }
  }

  const statusColor = (s) => ({
    queued:     'var(--text-muted)',
    uploading:  'var(--primary)',
    processing: '#60a5fa',
    done:       'var(--accent)',
    error:      'var(--danger)',
  }[s] || 'var(--text-muted)')

  const statusLabel = (item) => {
    if (item.status === 'queued')     return 'Queued'
    if (item.status === 'uploading')  return `Uploading ${item.progress}%`
    if (item.status === 'processing') return `Processing ${item.progress}%…`
    if (item.status === 'done')       return '✓ Done'
    if (item.status === 'error')      return `✗ ${item.error}`
    return ''
  }

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ fontSize: '1.0rem', fontWeight: 700, color: 'var(--text)' }}>Load Block Model</div>

      {/* Server-side model list */}
      {models.length > 0 && (
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Available Datasets (server-side)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {models.map(m => (
              <button
                key={m.filename}
                onClick={() => handlePreload(m.filename)}
                disabled={!!loading}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '8px 12px',
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)', cursor: loading ? 'not-allowed' : 'pointer',
                  color: 'var(--text)', fontSize: '0.78rem', textAlign: 'left',
                  opacity: loading && loading !== m.filename ? 0.5 : 1,
                  transition: 'border-color 0.15s',
                }}
                onMouseEnter={e => { if (!loading) e.currentTarget.style.borderColor = 'var(--primary)' }}
                onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
              >
                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.75rem' }}>
                  {loading === m.filename ? <><span style={{ marginRight: 6 }}>⏳</span>Loading…</> : m.filename}
                </span>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', marginLeft: 8, whiteSpace: 'nowrap' }}>
                  {m.size_mb} MB
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Upload queue */}
      {queue.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Upload Queue ({queue.length})
            </span>
            <button
              onClick={() => { queueRef.current = []; setQueue([]) }}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.72rem' }}
            >
              Clear all
            </button>
          </div>

          {queue.map(item => (
            <div key={item.id} style={{
              background: 'var(--bg)', border: '1px solid var(--border)',
              borderRadius: 'var(--radius)', padding: '8px 10px',
              display: 'flex', flexDirection: 'column', gap: 5,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.name}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <span style={{ fontSize: '0.7rem', color: statusColor(item.status) }}>
                    {statusLabel(item)}
                  </span>
                  {(item.status === 'queued' || item.status === 'done' || item.status === 'error') && (
                    <button onClick={() => removeItem(item.id)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.8rem', lineHeight: 1 }}>
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Progress bar */}
              {(item.status === 'uploading' || item.status === 'processing' || item.status === 'done') && (
                <div style={{ height: 5, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${item.progress}%`,
                    borderRadius: 3,
                    transition: 'width 0.2s ease',
                    background: item.status === 'done'
                      ? 'var(--accent)'
                      : item.status === 'processing'
                      ? 'linear-gradient(90deg, #60a5fa, var(--accent))'
                      : 'var(--primary)',
                    animation: item.status === 'processing' ? 'progressPulse 1.2s ease-in-out infinite' : 'none',
                  }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Drop zone */}
      <div style={{ borderTop: queue.length ? '1px solid var(--border)' : 'none', paddingTop: queue.length ? 14 : 0 }}>
        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Upload Your Own CSV
        </div>
        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 10 }}>
          Columns required: <span style={{ fontFamily: 'var(--mono)', color: 'var(--primary)' }}>XC, YC, ZC, AU, DENSITY</span>
        </div>
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); enqueue(e.dataTransfer.files) }}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `2px dashed ${dragging ? 'var(--primary)' : 'var(--border)'}`,
            borderRadius: 'var(--radius)',
            background: dragging ? 'rgba(245,158,11,0.06)' : 'var(--bg)',
            padding: '24px 16px', textAlign: 'center', cursor: 'pointer',
            transition: 'all 0.15s',
          }}
        >
          <div style={{ fontSize: '1.6rem', marginBottom: 6 }}>📂</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Drag &amp; drop one or more CSV files, or click to browse
          </div>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        multiple
        style={{ display: 'none' }}
        onChange={e => { enqueue(e.target.files); e.target.value = '' }}
      />
    </div>
  )
}
