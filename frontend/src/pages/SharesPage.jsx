import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import CopyMenu from '../components/CopyMenu'
import { formatSize } from '../lib/format'
import {
  ShareIcon, TrashIcon,
  ImageIcon, VideoIcon, MusicIcon, ArchiveIcon, CodeIcon, FileIcon,
} from '../components/icons'

const TYPE_ICON = { image: ImageIcon, video: VideoIcon, audio: MusicIcon, archive: ArchiveIcon, code: CodeIcon }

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

// Global share manager: every link across all files, with copy + revoke.
// Links are minted per-file from the file's share dialog (Files page).
export default function SharesPage({ onAuthError }) {
  const [shares, setShares] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [toast, setToast] = useState(null)

  const flash = useCallback((kind, msg) => {
    setToast({ kind, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.listAllShares()
      setShares(data.shares || [])
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [onAuthError])

  useEffect(() => {
    load()
  }, [load])

  async function handleRevoke(id) {
    if (!window.confirm('撤销这条分享链接？撤销后链接立即失效，不可恢复。')) return
    try {
      await api.deleteShare(id)
      setShares((prev) => prev.filter((s) => s.id !== id))
      flash('s', '链接已撤销')
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  return (
    <div className="page">
      <div className="moments-head">
        <div>
          <h1 className="page-title">分享</h1>
          <div className="crumb">查看与管理所有分享链接 · 链接打开即可直接预览文件</div>
        </div>
        <ThemeToggle />
      </div>

      {loading ? (
        <div className="moments-loading">正在加载…</div>
      ) : error ? (
        <div className="empty">
          <p>加载失败：{error}</p>
          <button className="btn btn-ghost" onClick={load}>重试</button>
        </div>
      ) : shares.length === 0 ? (
        <div className="empty">
          <ShareIcon size={36} aria-hidden="true" />
          <p>还没有分享链接。去「文件」页点某个文件的分享按钮即可创建。</p>
        </div>
      ) : (
        <div className="share-list">
          {shares.map((s) => {
            const Icon = TYPE_ICON[s.file_type] || FileIcon
            const dead = isDead(s)
            return (
              <div className={`share-row${dead ? ' dead' : ''}`} key={s.id}>
                <span className="share-row-ico"><Icon size={18} /></span>
                <div className="share-row-main">
                  <span className="share-row-name" title={s.original_filename}>
                    {s.original_filename}
                    <span className="share-row-size">· {formatSize(s.file_size)}</span>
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
                    name={s.original_filename}
                    fileType={s.file_type}
                    onCopied={(label) => flash('s', `已复制${label}`)}
                    onError={(m) => flash('e', m)}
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

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}
