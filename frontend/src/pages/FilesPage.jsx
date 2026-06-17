import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import Topbar from '../components/Topbar'
import FileCard from '../components/FileCard'
import ShareDialog from '../components/ShareDialog'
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
  const [sharing, setSharing] = useState(null) // file being shared (opens the dialog)
  const inputRef = useRef(null)
  // dragenter/dragleave fire for every child element, so a boolean flickers.
  // Count enters minus leaves; the overlay shows only while depth > 0.
  const dragDepth = useRef(0)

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

  // Open the share dialog so the user can set an expiry + access cap before
  // minting the link (and review/revoke existing links for this file).
  function handleShare(file) {
    setSharing(file)
  }

  // Only react to actual file drags (not text/selection drags within the page).
  const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes('Files')

  function onDragEnter(e) {
    if (!isFileDrag(e)) return
    e.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }
  function onDragLeave(e) {
    if (!isFileDrag(e)) return
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  function onDrop(e) {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (e.dataTransfer?.files?.length) doUpload(e.dataTransfer.files)
  }

  return (
    <div
      className={`page${dragging ? ' dragging' : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={(e) => {
        // Must preventDefault on dragover too, or the browser rejects the drop.
        if (isFileDrag(e)) e.preventDefault()
      }}
      onDragLeave={onDragLeave}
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

      {sharing && (
        <ShareDialog
          file={sharing}
          onClose={() => setSharing(null)}
          flash={flash}
          onAuthError={onAuthError}
        />
      )}

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}
