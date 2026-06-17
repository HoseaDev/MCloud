import { useEffect, useRef, useState } from 'react'
import { CopyIcon } from './icons'

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Build the copyable representations of a share link. Images get embed-style
// Markdown/HTML (![]() / <img>), everything else gets link-style.
function buildFormats({ url, downloadUrl, name, isImage }) {
  const safe = escapeHtml(name)
  return [
    { key: 'url', label: '链接', value: url },
    { key: 'md', label: 'Markdown', value: isImage ? `![${name}](${url})` : `[${name}](${url})` },
    {
      key: 'html',
      label: 'HTML',
      value: isImage ? `<img src="${url}" alt="${safe}">` : `<a href="${url}">${safe}</a>`,
    },
    { key: 'dl', label: '直链下载', value: downloadUrl },
  ]
}

// A copy button that opens a small menu offering the link in several formats.
// Reused by the share dialog and the shares page.
export default function CopyMenu({ token, name, fileType, onCopied, onError }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  const origin = window.location.origin
  // Page link is the SPA route; direct download hits the public API endpoint.
  const url = `${origin}/shared/${token}`
  const formats = buildFormats({
    url,
    downloadUrl: `${origin}/api/shared/${token}/download`,
    name,
    isImage: fileType === 'image',
  })

  // Close on outside click / Esc while open.
  useEffect(() => {
    if (!open) return
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function copy(fmt) {
    setOpen(false) // close immediately; feedback comes from the toast
    try {
      await navigator.clipboard.writeText(fmt.value)
      onCopied?.(fmt.label)
    } catch {
      onError?.('复制失败，请手动复制')
    }
  }

  return (
    <div className="copy-menu" ref={ref}>
      <button
        type="button"
        className="icon-btn sm"
        title="复制"
        aria-label="复制链接"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <CopyIcon size={16} />
      </button>
      {open && (
        <div className="copy-menu-pop" role="menu">
          {formats.map((f) => (
            <button
              type="button"
              key={f.key}
              role="menuitem"
              className="copy-menu-item"
              onClick={() => copy(f)}
            >
              <span>{f.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
