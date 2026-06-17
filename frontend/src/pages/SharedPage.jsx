import { useEffect, useState } from 'react'
import { api, sharedDownloadUrl } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import {
  DownloadIcon, ImageIcon, VideoIcon, MusicIcon, ArchiveIcon, CodeIcon, FileIcon,
} from '../components/icons'
import { formatSize } from '../lib/format'

const TYPE_ICON = { image: ImageIcon, video: VideoIcon, audio: MusicIcon, archive: ArchiveIcon, code: CodeIcon }

// PUBLIC page for /shared/:token — renders WITHOUT auth. Fetches metadata from
// the public /api/shared/:token endpoint; 410 means expired / over-limit.
export default function SharedPage({ token }) {
  const [state, setState] = useState({ status: 'loading' }) // loading | ok | expired | error
  const [info, setInfo] = useState(null)

  useEffect(() => {
    let alive = true
    api
      .sharedInfo(token)
      .then((data) => {
        if (!alive) return
        setInfo(data)
        setState({ status: 'ok' })
      })
      .catch((e) => {
        if (!alive) return
        if (e.status === 410) setState({ status: 'expired' })
        else setState({ status: 'error', message: e.message })
      })
    return () => {
      alive = false
    }
  }, [token])

  const TypeIcon = info ? TYPE_ICON[info.file_type] || FileIcon : FileIcon

  return (
    <div className="shared-gate">
      <div className="auth-corner">
        <ThemeToggle />
      </div>

      <div className="shared-card">
        <div className="shared-brand">
          <span className="logo">M</span>
          <span className="brand-name">MCloud</span>
        </div>

        {state.status === 'loading' && <p className="shared-sub">正在加载分享内容…</p>}

        {state.status === 'expired' && (
          <>
            <h1 className="shared-title">链接已失效</h1>
            <p className="shared-sub">这个分享链接已过期或达到访问次数上限。</p>
          </>
        )}

        {state.status === 'error' && (
          <>
            <h1 className="shared-title">无法打开</h1>
            <p className="shared-sub">{state.message || '分享内容不存在或已被移除。'}</p>
          </>
        )}

        {state.status === 'ok' && info && (
          <>
            <div className="shared-icon"><TypeIcon size={40} /></div>
            <h1 className="shared-title" title={info.original_filename}>{info.original_filename}</h1>
            <p className="shared-sub tnum">{formatSize(info.file_size)}</p>
            <a className="btn btn-primary shared-download" href={sharedDownloadUrl(token)}>
              <DownloadIcon size={18} /> 下载文件
            </a>
          </>
        )}
      </div>
    </div>
  )
}
