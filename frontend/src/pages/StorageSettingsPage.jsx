import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import { CloudIcon, CheckIcon, CloseIcon } from '../components/icons'
import { formatSize } from '../lib/format'

// Display metadata + config field shapes per provider (from SPEC storage drivers).
const PROVIDERS = {
  local: { label: '本地磁盘', fields: [] },
  s3: {
    label: 'S3 兼容',
    fields: [
      { key: 'endpoint', label: 'Endpoint' },
      { key: 'region', label: 'Region' },
      { key: 'bucket', label: 'Bucket' },
      { key: 'accessKey', label: 'Access Key' },
      { key: 'secretKey', label: 'Secret Key', secret: true },
    ],
  },
  oss: {
    label: '阿里云 OSS',
    fields: [
      { key: 'endpoint', label: 'Endpoint' },
      { key: 'region', label: 'Region' },
      { key: 'bucket', label: 'Bucket' },
      { key: 'accessKey', label: 'Access Key' },
      { key: 'secretKey', label: 'Secret Key', secret: true },
    ],
  },
  cos: {
    label: '腾讯云 COS',
    fields: [
      { key: 'region', label: 'Region' },
      { key: 'bucket', label: 'Bucket' },
      { key: 'accessKey', label: 'SecretId' },
      { key: 'secretKey', label: 'SecretKey', secret: true },
    ],
  },
  webdav: {
    label: 'WebDAV（坚果云）',
    fields: [
      { key: 'url', label: '服务地址 URL' },
      { key: 'user', label: '用户名' },
      { key: 'pass', label: '密码', secret: true },
    ],
  },
}

function providerLabel(p) {
  return PROVIDERS[p]?.label || p
}

export default function StorageSettingsPage({ onAuthError }) {
  const [config, setConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [toast, setToast] = useState(null)
  const [editing, setEditing] = useState(null) // provider key being edited

  const flash = useCallback((kind, msg) => {
    setToast({ kind, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.storageConfig()
      setConfig(data)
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

  async function handleActivate(provider) {
    try {
      await api.setActiveProvider(provider)
      flash('s', `已切换到「${providerLabel(provider)}」`)
      await load()
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      flash('e', e.message)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <PageHead />
        <div className="moments-loading">正在加载…</div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="page">
        <PageHead />
        <div className="empty">
          <p>加载失败：{error}</p>
          <button className="btn btn-ghost" onClick={load}>重试</button>
        </div>
      </div>
    )
  }

  const active = config?.active_provider
  const usage = config?.usage || { used: 0, total: 0 }
  const pct = usage.total > 0 ? Math.min(100, Math.round((usage.used / usage.total) * 100)) : 0
  // Merge known providers with whatever the API returned for `configured`.
  const apiProviders = Object.fromEntries((config?.providers || []).map((p) => [p.provider, p]))
  const order = ['local', 's3', 'oss', 'cos', 'webdav']

  return (
    <div className="page">
      <PageHead />

      <section className="panel usage-panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">当前存储</h2>
            <p className="panel-sub">活跃后端：<b>{providerLabel(active)}</b></p>
          </div>
          <span className="badge"><CloudIcon size={14} /> {providerLabel(active)}</span>
        </div>
        <div className="usage-big">
          <div className="usage-label">
            <span>已用空间</span>
            <span className="tnum">{formatSize(usage.used)} / {formatSize(usage.total)}（{pct}%）</span>
          </div>
          <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      </section>

      <h2 className="section-title">存储后端</h2>
      <div className="provider-list">
        {order.map((key) => {
          const meta = PROVIDERS[key]
          if (!meta) return null
          const configured = key === 'local' ? true : apiProviders[key]?.configured ?? false
          const isActive = key === active
          return (
            <div className={`provider-card${isActive ? ' active' : ''}`} key={key}>
              <div className="provider-main">
                <span className="provider-ico"><CloudIcon size={20} /></span>
                <div className="provider-meta">
                  <div className="provider-name">
                    {meta.label}
                    {isActive && <span className="pill pill-active">使用中</span>}
                    {configured ? (
                      <span className="pill pill-ok"><CheckIcon size={11} /> 已配置</span>
                    ) : (
                      <span className="pill pill-muted">未配置</span>
                    )}
                  </div>
                  <div className="provider-key mono">{key}</div>
                </div>
              </div>
              <div className="provider-actions">
                {meta.fields.length > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={() => setEditing(key)}>配置</button>
                )}
                {!isActive && (configured || key === 'local') && (
                  <button type="button" className="btn btn-primary" onClick={() => handleActivate(key)}>设为活跃</button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {editing && (
        <ProviderEditor
          provider={editing}
          meta={PROVIDERS[editing]}
          onClose={() => setEditing(null)}
          onAuthError={onAuthError}
          onSaved={async () => { setEditing(null); flash('s', '配置已保存'); await load() }}
          flash={flash}
        />
      )}
      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.msg}</div>}
    </div>
  )
}

function PageHead() {
  return (
    <div className="moments-head">
      <div>
        <h1 className="page-title">存储设置</h1>
        <div className="crumb">管理你的云存储后端与空间用量</div>
      </div>
      <ThemeToggle />
    </div>
  )
}

function ProviderEditor({ provider, meta, onClose, onSaved, onAuthError, flash }) {
  const [values, setValues] = useState(() => Object.fromEntries(meta.fields.map((f) => [f.key, ''])))
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)

  function set(key, v) {
    setValues((prev) => ({ ...prev, [key]: v }))
  }

  async function handleTest() {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testStorage(provider, values)
      setTestResult({ ok: res.ok, message: res.message || (res.ok ? '连接成功' : '连接失败') })
    } catch (e) {
      if (e instanceof api.AuthError) return onAuthError?.()
      setTestResult({ ok: false, message: e.message })
    } finally {
      setTesting(false)
    }
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      await api.setProviderConfig(provider, values)
      await onSaved()
    } catch (err) {
      if (err instanceof api.AuthError) return onAuthError?.()
      flash('e', err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={handleSave}>
        <div className="modal-head">
          <h2 className="modal-title">配置 {meta.label}</h2>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="关闭"><CloseIcon size={16} /></button>
        </div>

        {meta.fields.map((f) => (
          <label className="field" key={f.key}>
            <span className="field-label">{f.label}</span>
            <input
              type={f.secret ? 'password' : 'text'}
              value={values[f.key]}
              onChange={(e) => set(f.key, e.target.value)}
              autoComplete="off"
              placeholder={f.label}
            />
          </label>
        ))}

        {testResult && (
          <div className={`test-result ${testResult.ok ? 'ok' : 'bad'}`} role="status">
            {testResult.ok ? <CheckIcon size={14} /> : <CloseIcon size={14} />} {testResult.message}
          </div>
        )}

        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={handleTest} disabled={testing}>
            {testing ? '测试中…' : '测试连接'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? '保存中…' : '保存配置'}</button>
        </div>
      </form>
    </div>
  )
}
