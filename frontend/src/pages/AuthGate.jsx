import { useState } from 'react'
import { api } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'

// Login + first-time setup gate. `mode` is 'setup' or 'login' (from
// /api/auth/status). On success it calls onAuthed() so App enters the app.
export default function AuthGate({ mode, onAuthed }) {
  const isSetup = mode === 'setup'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    if (!username.trim()) return setError('请输入用户名')
    if (password.length < 6) return setError('密码至少需要 6 个字符')
    if (isSetup && password !== confirm) return setError('两次输入的密码不一致')

    setBusy(true)
    try {
      if (isSetup) await api.setup({ username: username.trim(), password })
      else await api.login({ username: username.trim(), password })
      onAuthed?.()
    } catch (err) {
      // AuthError on login = bad credentials.
      setError(err instanceof api.AuthError ? '用户名或密码错误' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-gate">
      <div className="auth-corner">
        <ThemeToggle />
      </div>
      <form className="auth-card" onSubmit={handleSubmit}>
        <span className="logo lg">M</span>
        <h1>{isSetup ? '欢迎来到 MCloud' : 'MCloud'}</h1>
        <p className="auth-sub">
          {isSetup ? '初次启动 · 创建你的私人账户' : '登录进入你的私人空间'}
        </p>

        <label className="field">
          <span className="field-label">用户名</span>
          <input
            id="mc-username"
            name="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            placeholder="你的用户名"
          />
        </label>

        <label className="field">
          <span className="field-label">密码</span>
          <input
            id="mc-password"
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            placeholder={isSetup ? '至少 6 个字符' : '你的密码'}
          />
        </label>

        {isSetup && (
          <label className="field">
            <span className="field-label">确认密码</span>
            <input
              id="mc-confirm-password"
              name="confirm-password"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              placeholder="再次输入密码"
            />
          </label>
        )}

        {error && <div className="auth-error" role="alert">{error}</div>}

        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
          {busy ? '请稍候…' : isSetup ? '创建账户并进入' : '登录'}
        </button>
      </form>
    </div>
  )
}
