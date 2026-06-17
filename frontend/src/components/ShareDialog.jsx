import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import { CloseIcon, TrashIcon, ShareIcon } from './icons'
import CopyMenu from './CopyMenu'

// Expiry presets → expires_hours (0 = permanent, per the backend contract).
const EXPIRY_OPTIONS = [
  { label: '1 小时', hours: 1 },
  { label: '24 小时', hours: 24 },
  { label: '7 天', hours: 168 },
  { label: '30 天', hours: 720 },
  { label: '永久有效', hours: 0 },
]

const shareUrl = (token) => `${window.location.origin}/shared/${token}`

function fmtDate(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

// Shares are limited by expiry only; dead once past expires_at.
function isDead(s) {
  return !!(s.expires_at && new Date(s.expires_at).getTime() <= Date.now())
}

// Per-file share manager: set an expiry, mint a link (opens the raw file in the
// browser), and review/revoke existing links.
export default function ShareDialog({ file, onClose, flash, onAuthError }) {
  const [hours, setHours] = useState(168)
  const [creating, setCreating] = useState(false)
  const [shares, setShares] = useState([])

  const loadShares = useCallback(async () => {
    try {
      const data = await api.listShares(file.id)
      setShares(data.shares || [])
    } catch (e) {
      if (e instanceof api.AuthError) onAuthError?.()
    }
  }, [file.id, onAuthError])

  useEffect(() => {
    loadShares()
  }, [loadShares])

  // Esc closes the dialog.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleCreate(e) {
    e.preventDefault()
    setCreating(true)
    try {
      const res = await api.createShare(file.id, { expiresHours: hours })
      try {
        await navigator.clipboard.writeText(shareUrl(res.token))
        flash?.('s', '分享链接已创建并复制到剪贴板')
      } catch {
        flash?.('s', '分享链接已创建')
      }
      await loadShares()
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash?.('e', e.message)
    } finally {
      setCreating(false)
    }
  }

  async function handleRevoke(id) {
    if (!window.confirm('撤销这条分享链接？撤销后链接立即失效，不可恢复。')) return
    try {
      await api.deleteShare(id)
      setShares((prev) => prev.filter((s) => s.id !== id))
      flash?.('s', '链接已撤销')
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash?.('e', e.message)
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={handleCreate}>
        <div className="modal-head">
          <h2 className="modal-title">分享文件</h2>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="关闭">
            <CloseIcon size={16} />
          </button>
        </div>
        <p className="share-sub" title={file.original_filename}>{file.original_filename}</p>

        <label className="field">
          <span className="field-label">有效期</span>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {EXPIRY_OPTIONS.map((o) => (
              <option key={o.hours} value={o.hours}>{o.label}</option>
            ))}
          </select>
        </label>
        <span className="field-hint">打开链接即可直接在浏览器中查看文件；超过有效期后链接自动失效。</span>

        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>关闭</button>
          <button type="submit" className="btn btn-primary" disabled={creating}>
            <ShareIcon size={16} /> {creating ? '创建中…' : '创建分享链接'}
          </button>
        </div>

        {shares.length > 0 && (
          <div className="share-list">
            <div className="share-list-title">已创建的链接 · {shares.length}</div>
            {shares.map((s) => {
              const dead = isDead(s)
              return (
                <div className={`share-row${dead ? ' dead' : ''}`} key={s.id}>
                  <div className="share-row-main">
                    <span className="share-row-link" title={shareUrl(s.token)}>
                      /shared/{s.token}
                    </span>
                    <span className="share-row-meta">
                      <span>{s.expires_at ? `到期 ${fmtDate(s.expires_at)}` : '永久有效'}</span>
                      <span>已下载 {s.access_count} 次</span>
                      {dead && <span className="share-badge">已失效</span>}
                    </span>
                  </div>
                  <div className="share-row-acts">
                    <CopyMenu
                      token={s.token}
                      name={file.original_filename}
                      fileType={file.file_type}
                      onCopied={(label) => flash?.('s', `已复制${label}`)}
                      onError={(m) => flash?.('e', m)}
                    />
                    <button
                      type="button"
                      className="icon-btn sm danger"
                      title="撤销"
                      aria-label="撤销"
                      onClick={() => handleRevoke(s.id)}
                    >
                      <TrashIcon size={16} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </form>
    </div>
  )
}
