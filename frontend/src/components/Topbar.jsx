import { useEffect, useRef, useState } from 'react'
import { SearchIcon, UploadIcon, PlusIcon } from './icons'
import ThemeToggle from './ThemeToggle'

export default function Topbar({ search, onSearch, onUpload, uploading, uploadPct }) {
  // Local input state debounced into the parent so we don't refetch per keystroke.
  const [value, setValue] = useState(search ?? '')
  const timer = useRef(null)

  useEffect(() => setValue(search ?? ''), [search])

  function handleChange(e) {
    const v = e.target.value
    setValue(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onSearch?.(v.trim()), 300)
  }

  return (
    <div className="topbar">
      <div className="search">
        <SearchIcon size={18} aria-hidden="true" />
        <input
          type="search"
          value={value}
          onChange={handleChange}
          placeholder="搜索文件…"
          aria-label="搜索文件"
        />
      </div>
      <button type="button" className="btn btn-ghost" onClick={() => onUpload?.('note')}>
        <PlusIcon size={18} aria-hidden="true" />
        新建笔记
      </button>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => onUpload?.('file')}
        disabled={uploading}
      >
        <UploadIcon size={18} aria-hidden="true" />
        {uploading ? `上传中 ${uploadPct}%` : '上传'}
      </button>
      <ThemeToggle />
    </div>
  )
}
