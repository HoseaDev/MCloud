import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import Topbar from '../components/Topbar'
import FileCard from '../components/FileCard'
import { UploadIcon } from '../components/icons'

function Skeleton() {
  return (
    <div className="grid" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <div className="card skeleton" key={i}>
          <div className="thumb sk" />
          <div className="meta">
            <div className="sk-line w70" />
            <div className="sk-line w40" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function FilesPage({ onAuthError }) {
  const [files, setFiles] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  const flash = useCallback((kind, msg) => {
    setToast({ kind, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(
    async (searchTerm) => {
      setLoading(true)
      setError(null)
      try {
        const data = await api.listFiles({ search: searchTerm, perPage: 24 })
        setFiles(data.files || [])
        setTotal(data.total || 0)
      } catch (e) {
        if (e instanceof api.AuthError) return onAuthError?.()
        setError(e.message)
      } finally {
        setLoading(false)
      }
    },
    [onAuthError]
  )

  useEffect(() => {
    load(search)
  }, [search, load])

  async function doUpload(fileList) {
    const list = Array.from(fileList || [])
    if (!list.length) return
    setUploading(true)
    setUploadPct(0)
    try {
      for (const f of list) {
        await api.uploadFile(f, { onProgress: setUploadPct })
      }
      flash('s', `已上传 ${list.length} 个文件`)
      await load(search)
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    } finally {
      setUploading(false)
      setUploadPct(0)
    }
  }

  function handleTopbarAction(kind) {
    if (kind === 'file') inputRef.current?.click()
    else flash('s', '新建笔记功能即将在「笔记」页接入')
  }

  async function handleDelete(file) {
    if (!window.confirm(`确定删除「${file.original_filename}」？此操作不可恢复。`)) return
    try {
      await api.deleteFile(file.id)
      setFiles((prev) => prev.filter((f) => f.id !== file.id))
      setTotal((t) => Math.max(0, t - 1))
      flash('s', '文件已删除')
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  async function handleShare(file) {
    try {
      const res = await api.createShare(file.id)
      const url = `${window.location.origin}/shared/${res.token || res.share_token || ''}`
      try {
        await navigator.clipboard.writeText(url)
        flash('s', '分享链接已复制到剪贴板')
      } catch {
        flash('s', `分享链接：${url}`)
      }
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  function onDrop(e) {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer?.files?.length) doUpload(e.dataTransfer.files)
  }

  return (
    <div
      className={`page${dragging ? ' dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          doUpload(e.target.files)
          e.target.value = ''
        }}
      />

      <Topbar
        search={search}
        onSearch={setSearch}
        onUpload={handleTopbarAction}
        uploading={uploading}
        uploadPct={uploadPct}
      />

      <h1 className="page-title">文件</h1>
      <div className="crumb">
        {search ? (
          <>
            搜索「{search}」 · <b className="tnum">{total} 个结果</b>
          </>
        ) : (
          <>
            全部文件 · <b className="tnum">共 {total} 个文件</b>
          </>
        )}
      </div>

      {loading ? (
        <Skeleton />
      ) : error ? (
        <div className="empty">
          <p>加载失败：{error}</p>
          <button className="btn btn-ghost" onClick={() => load(search)}>
            重试
          </button>
        </div>
      ) : files.length === 0 ? (
        <div className="empty">
          <UploadIcon size={36} aria-hidden="true" />
          <p>{search ? '没有匹配的文件' : '还没有文件，拖拽到这里或点右上角上传'}</p>
          {!search && (
            <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>
              <UploadIcon size={18} aria-hidden="true" /> 上传第一个文件
            </button>
          )}
        </div>
      ) : (
        <div className="grid">
          {files.map((f) => (
            <FileCard key={f.id} file={f} onShare={handleShare} onDelete={handleDelete} />
          ))}
        </div>
      )}

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <UploadIcon size={40} />
            <span>松手即可上传</span>
          </div>
        </div>
      )}

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}
