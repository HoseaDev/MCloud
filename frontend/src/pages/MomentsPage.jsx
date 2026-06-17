import { useCallback, useEffect, useRef, useState } from 'react'
import { api, fileUrl, thumbUrl } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import {
  MomentIcon, PaperclipIcon, SendIcon, TrashIcon, CloseIcon, CopyIcon, CheckIcon,
  ImageIcon, VideoIcon, MusicIcon, ArchiveIcon, CodeIcon, FileIcon,
} from '../components/icons'

const TYPE_ICON = { image: ImageIcon, video: VideoIcon, audio: MusicIcon, archive: ArchiveIcon, code: CodeIcon }
const PER_PAGE = 30

function timeLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return `今天 ${hm}`
  const sameYear = d.getFullYear() === now.getFullYear()
  const md = `${d.getMonth() + 1}月${d.getDate()}日`
  return sameYear ? `${md} ${hm}` : `${d.getFullYear()}年${md} ${hm}`
}

function Attachment({ att }) {
  const Icon = TYPE_ICON[att.file_type] || FileIcon
  if (att.file_type === 'image' && att.has_thumbnail) {
    return (
      <a className="att att-img" href={fileUrl(att.file_id)} target="_blank" rel="noopener noreferrer"
        aria-label={`打开 ${att.original_filename}`}>
        <img src={thumbUrl(att.file_id)} alt={att.original_filename} loading="lazy" />
      </a>
    )
  }
  return (
    <a className="att att-file" href={fileUrl(att.file_id)} target="_blank" rel="noopener noreferrer">
      <span className="att-ico"><Icon size={18} /></span>
      <span className="att-name" title={att.original_filename}>{att.original_filename}</span>
    </a>
  )
}

export default function MomentsPage({ onAuthError }) {
  const [moments, setMoments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [toast, setToast] = useState(null)
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [posting, setPosting] = useState(false)
  const [copiedId, setCopiedId] = useState(null) // moment id showing the "copied" tick
  const fileRef = useRef(null)

  const flash = useCallback((kind, msg) => {
    setToast({ kind, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      // Newest-first from the API; we render bottom-up (newest at the bottom,
      // chat-style) by reversing for display.
      const data = await api.listMoments({ page: 1, perPage: PER_PAGE })
      setMoments((data.moments || []).slice().reverse())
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

  function pickFiles(list) {
    const next = Array.from(list || [])
    if (next.length) setFiles((prev) => [...prev, ...next])
  }

  async function handlePost(e) {
    e?.preventDefault()
    if (!text.trim() && files.length === 0) return
    setPosting(true)
    try {
      await api.createMoment({ content: text.trim(), files })
      setText('')
      setFiles([])
      await load()
    } catch (err) {
      if (err instanceof api.AuthError) return onAuthError?.()
      flash('e', err.message)
    } finally {
      setPosting(false)
    }
  }

  function onKeyDown(e) {
    // Cmd/Ctrl + Enter sends.
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handlePost(e)
  }

  async function handleCopy(m) {
    try {
      await navigator.clipboard.writeText(m.content || '')
      setCopiedId(m.id)
      setTimeout(() => setCopiedId((id) => (id === m.id ? null : id)), 1600)
    } catch {
      flash('e', '复制失败，请手动选择文本')
    }
  }

  async function handleDelete(m) {
    if (!window.confirm('删除这条记录？此操作不可恢复。')) return
    try {
      await api.deleteMoment(m.id)
      setMoments((prev) => prev.filter((x) => x.id !== m.id))
      flash('s', '已删除')
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  return (
    <div className="page moments-page">
      <div className="moments-head">
        <div>
          <h1 className="page-title">随心记录</h1>
          <div className="crumb">写给自己的时间流 · 安静的私人角落</div>
        </div>
        <ThemeToggle />
      </div>

      <div className="timeline">
        {loading ? (
          <div className="moments-loading">正在加载…</div>
        ) : error ? (
          <div className="empty">
            <p>加载失败：{error}</p>
            <button className="btn btn-ghost" onClick={load}>重试</button>
          </div>
        ) : moments.length === 0 ? (
          <div className="empty">
            <MomentIcon size={36} aria-hidden="true" />
            <p>还没有记录。此刻在想什么？写下来吧。</p>
          </div>
        ) : (
          moments.map((m) => (
            <div className="bubble-row" key={m.id}>
              <div className="bubble">
                {m.content && <div className="bubble-text">{m.content}</div>}
                {m.attachments?.length > 0 && (
                  <div className="bubble-atts">
                    {m.attachments.map((a) => <Attachment key={a.file_id} att={a} />)}
                  </div>
                )}
              </div>
              <div className="bubble-foot">
                <span className="bubble-time tnum">{timeLabel(m.created_at)}</span>
                <div className="bubble-actions">
                  {m.content && (
                    <button
                      type="button"
                      className="bubble-act"
                      title={copiedId === m.id ? '已复制' : '复制文本'}
                      aria-label="复制文本"
                      onClick={() => handleCopy(m)}
                    >
                      {copiedId === m.id ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="bubble-act bubble-act-del"
                    title="删除"
                    aria-label="删除"
                    onClick={() => handleDelete(m)}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <form className="composer" onSubmit={handlePost}>
        {files.length > 0 && (
          <div className="composer-files">
            {files.map((f, i) => (
              <span className="chip" key={`${f.name}-${i}`}>
                {f.name}
                <button type="button" aria-label="移除" onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}>
                  <CloseIcon size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="composer-row">
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { pickFiles(e.target.files); e.target.value = '' }} />
          <button type="button" className="icon-btn" title="添加附件" aria-label="添加附件" onClick={() => fileRef.current?.click()}>
            <PaperclipIcon size={18} />
          </button>
          <textarea
            className="composer-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="此刻在想什么…"
            title="⌘/Ctrl + Enter 发送"
            rows={1}
          />
          <button type="submit" className="btn btn-primary" disabled={posting || (!text.trim() && files.length === 0)}>
            <SendIcon size={16} /> {posting ? '发送中' : '发送'}
          </button>
        </div>
      </form>

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}
