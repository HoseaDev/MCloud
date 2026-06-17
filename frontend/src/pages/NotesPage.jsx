import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import { SearchIcon, PlusIcon, NoteIcon, EditIcon, TrashIcon, CloseIcon, TagIcon } from '../components/icons'
import { formatDate } from '../lib/format'

const PER_PAGE = 12

function parseTags(str) {
  return (str || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

export default function NotesPage({ onAuthError }) {
  const [notes, setNotes] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [toast, setToast] = useState(null)
  const [editor, setEditor] = useState(null) // null | { id?, title, content, tags }
  const searchTimer = useRef(null)

  const flash = useCallback((kind, msg) => {
    setToast({ kind, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.listNotes({ page, perPage: PER_PAGE, search })
      setNotes(data.notes || [])
      setTotal(data.total || 0)
      setPages(data.pages || 1)
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [page, search, onAuthError])

  useEffect(() => {
    load()
  }, [load])

  function onSearchInput(v) {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      setPage(1)
      setSearch(v.trim())
    }, 300)
  }

  async function handleSave(draft) {
    try {
      if (draft.id) await api.updateNote(draft.id, draft)
      else await api.createNote(draft)
      setEditor(null)
      flash('s', draft.id ? '笔记已更新' : '笔记已创建')
      if (!draft.id) setPage(1)
      await load()
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  async function handleDelete(note) {
    if (!window.confirm(`确定删除「${note.title || '无标题笔记'}」？此操作不可恢复。`)) return
    try {
      await api.deleteNote(note.id)
      flash('s', '笔记已删除')
      await load()
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  return (
    <div className="page">
      <div className="topbar">
        <div className="search">
          <SearchIcon size={18} aria-hidden="true" />
          <input
            type="search"
            defaultValue={search}
            onChange={(e) => onSearchInput(e.target.value)}
            placeholder="搜索笔记…"
            aria-label="搜索笔记"
          />
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditor({ title: '', content: '', tags: '' })}>
          <PlusIcon size={18} aria-hidden="true" />
          新建笔记
        </button>
        <ThemeToggle />
      </div>

      <h1 className="page-title">笔记</h1>
      <div className="crumb">
        {search ? (
          <>搜索「{search}」 · <b className="tnum">{total} 个结果</b></>
        ) : (
          <>全部笔记 · <b className="tnum">共 {total} 篇</b></>
        )}
      </div>

      {loading ? (
        <div className="note-grid" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div className="note-card skeleton" key={i}>
              <div className="sk-line w70" />
              <div className="sk-line w40" />
              <div className="sk-line w70" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="empty">
          <p>加载失败：{error}</p>
          <button className="btn btn-ghost" onClick={load}>重试</button>
        </div>
      ) : notes.length === 0 ? (
        <div className="empty">
          <NoteIcon size={36} aria-hidden="true" />
          <p>{search ? '没有匹配的笔记' : '还没有笔记，记下一点想法吧'}</p>
          {!search && (
            <button className="btn btn-primary" onClick={() => setEditor({ title: '', content: '', tags: '' })}>
              <PlusIcon size={18} aria-hidden="true" /> 写第一篇笔记
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="note-grid">
            {notes.map((n) => (
              <article className="note-card" key={n.id}>
                <h3 className="note-title">{n.title || '无标题笔记'}</h3>
                <p className="note-body">{n.content || '（空）'}</p>
                {parseTags(n.tags).length > 0 && (
                  <div className="note-tags">
                    {parseTags(n.tags).map((t) => (
                      <span className="tag" key={t}><TagIcon size={12} /> {t}</span>
                    ))}
                  </div>
                )}
                <div className="note-foot">
                  <span className="tnum note-date">{formatDate(n.updated_at || n.created_at)}</span>
                  <div className="note-actions">
                    <button type="button" className="icon-btn sm" title="编辑" aria-label="编辑"
                      onClick={() => setEditor({ id: n.id, title: n.title || '', content: n.content || '', tags: n.tags || '' })}>
                      <EditIcon size={15} />
                    </button>
                    <button type="button" className="icon-btn sm danger" title="删除" aria-label="删除"
                      onClick={() => handleDelete(n)}>
                      <TrashIcon size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {pages > 1 && (
            <div className="pager">
              <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
              <span className="pager-info tnum">{page} / {pages}</span>
              <button className="btn btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>下一页</button>
            </div>
          )}
        </>
      )}

      {editor && <NoteEditor draft={editor} onClose={() => setEditor(null)} onSave={handleSave} />}
      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}

function NoteEditor({ draft, onClose, onSave }) {
  const [title, setTitle] = useState(draft.title)
  const [content, setContent] = useState(draft.content)
  const [tags, setTags] = useState(draft.tags)
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    // Normalize tags to a clean comma-separated string.
    const cleanTags = parseTags(tags).join(', ')
    await onSave({ id: draft.id, title: title.trim(), content, tags: cleanTags })
    setSaving(false)
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <h2 className="modal-title">{draft.id ? '编辑笔记' : '新建笔记'}</h2>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="关闭"><CloseIcon size={16} /></button>
        </div>

        <label className="field">
          <span className="field-label">标题</span>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="给这篇笔记起个标题" autoFocus />
        </label>

        <label className="field">
          <span className="field-label">内容</span>
          <textarea className="note-textarea" value={content} onChange={(e) => setContent(e.target.value)} placeholder="写点什么…" rows={10} />
        </label>

        <label className="field">
          <span className="field-label">标签（用逗号分隔）</span>
          <input type="text" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="如：想法, 待办, 读书" />
        </label>

        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>取消</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? '保存中…' : '保存'}</button>
        </div>
      </form>
    </div>
  )
}
