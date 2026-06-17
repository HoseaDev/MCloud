import { FilesIcon, NoteIcon, MomentIcon, ShareIcon, SettingsIcon, LogoutIcon } from './icons'
import { formatSize } from '../lib/format'

const NAV = [
  { key: 'files', label: '文件', Icon: FilesIcon },
  { key: 'notes', label: '笔记', Icon: NoteIcon },
  { key: 'moments', label: '随心记录', Icon: MomentIcon },
  { key: 'shares', label: '分享', Icon: ShareIcon },
  { key: 'settings', label: '存储设置', Icon: SettingsIcon },
]

export default function Sidebar({ active, onNavigate, usage, onLogout }) {
  const used = usage?.used ?? 0
  const total = usage?.total ?? 0
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0

  return (
    <aside className="side">
      <div className="side-brand">
        <span className="logo">M</span>
        <span className="brand-name">MCloud</span>
      </div>
      <nav aria-label="主导航">
        {NAV.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={`nav-item${active === key ? ' active' : ''}`}
            aria-current={active === key ? 'page' : undefined}
            onClick={() => onNavigate?.(key)}
          >
            <Icon size={18} className="nav-ico" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="side-foot">
        {total > 0 && (
          <div className="usage">
            <div className="usage-label">
              <span>已用空间</span>
              <span className="tnum">
                {formatSize(used)} / {formatSize(total)}
              </span>
            </div>
            <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        {onLogout && (
          <button type="button" className="nav-item logout-item" onClick={onLogout}>
            <LogoutIcon size={18} className="nav-ico" aria-hidden="true" />
            <span>退出登录</span>
          </button>
        )}
      </div>
    </aside>
  )
}
