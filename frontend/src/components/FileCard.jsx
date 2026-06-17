import { useState } from 'react'
import { thumbUrl, fileUrl } from '../api/client'
import { formatSize, formatDate } from '../lib/format'
import { ImageIcon, VideoIcon, MusicIcon, ArchiveIcon, CodeIcon, FileIcon, ShareIcon, TrashIcon } from './icons'

const TYPE_ICON = {
  image: ImageIcon,
  video: VideoIcon,
  audio: MusicIcon,
  archive: ArchiveIcon,
  code: CodeIcon,
}

export default function FileCard({ file, onShare, onDelete }) {
  const [thumbFailed, setThumbFailed] = useState(false)
  const TypeIcon = TYPE_ICON[file.file_type] || FileIcon
  const showThumb = file.has_thumbnail && !thumbFailed

  return (
    <div className="card">
      <a
        className={`thumb thumb-${file.file_type || 'other'}`}
        href={fileUrl(file.id)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`打开 ${file.original_filename}`}
      >
        {showThumb ? (
          <img
            src={thumbUrl(file.id)}
            alt={file.original_filename}
            loading="lazy"
            onError={() => setThumbFailed(true)}
          />
        ) : (
          <span className="thumb-ico" aria-hidden="true">
            <TypeIcon size={30} />
          </span>
        )}
      </a>
      <div className="meta">
        <div className="fname" title={file.original_filename}>
          {file.original_filename}
        </div>
        <div className="fsub">
          <span className="tnum">{formatSize(file.file_size)}</span>
          <span className="tnum">{formatDate(file.created_at || file.upload_time)}</span>
        </div>
      </div>
      <div className="card-actions">
        <button type="button" className="icon-btn sm" onClick={() => onShare?.(file)} aria-label="分享" title="分享">
          <ShareIcon size={16} />
        </button>
        <button type="button" className="icon-btn sm danger" onClick={() => onDelete?.(file)} aria-label="删除" title="删除">
          <TrashIcon size={16} />
        </button>
      </div>
    </div>
  )
}
