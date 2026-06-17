import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'

// Login + first-time setup gate. `mode` is 'setup' or 'login' (from
// /api/auth/status). On success it calls onAuthed() so App enters the app.
//
// Login is brute-force throttled server-side: after a few failures the backend
// demands a captcha (shown below), and further failures temporarily ban the IP
// (a countdown disables the form until it auto-lifts).
export default function AuthGate({ mode, onAuthed }) {
  const isSetup = mode === 'setup'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  // Throttle state. captcha = { id, svg } when a captcha is required.
  const [captcha, setCaptcha] = useState(null)
  const [captchaAnswer, setCaptchaAnswer] = useState('')
  const [banSeconds, setBanSeconds] = useState(0) // >0 → form disabled, counting down
  const banTimer = useRef(null)

  // On the login screen, ask whether this IP is already being throttled so we
  // can pre-show the captcha (e.g. after a refresh mid-lockout).
  useEffect(() => {
    if (isSetup) return
    let alive = true
    api.getCaptcha().then((c) => {
      if (!alive) return
      if (c.banned) startBanCountdown(c.retry_after)
      if (c.required) setCaptcha({ id: c.id, svg: c.svg })
    }).catch(() => {})
    return () => {
      alive = false
      if (banTimer.current) clearInterval(banTimer.current)
    }
  }, [isSetup])

  function startBanCountdown(seconds) {
    if (banTimer.current) clearInterval(banTimer.current)
    setBanSeconds(seconds)
    banTimer.current = setInterval(() => {
      setBanSeconds((s) => {
        if (s <= 1) {
          clearInterval(banTimer.current)
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  async function refreshCaptcha() {
    try {
      const c = await api.getCaptcha()
      setCaptcha({ id: c.id, svg: c.svg })
    } catch {
      /* ignore — next submit will re-prompt */
    }
    setCaptchaAnswer('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    if (!username.trim()) return setError('请输入用户名')
    if (password.length < 6) return setError('密码至少需要 6 个字符')
    if (isSetup && password !== confirm) return setError('两次输入的密码不一致')
    if (captcha && !captchaAnswer.trim()) return setError('请输入验证码')

    setBusy(true)
    try {
      if (isSetup) {
        await api.setup({ username: username.trim(), password })
      } else {
        await api.login({
          username: username.trim(),
          password,
          captchaId: captcha?.id,
          captchaAnswer: captcha ? captchaAnswer : undefined,
        })
      }
      onAuthed?.()
    } catch (err) {
      // AuthError can still come from setup (session redirect); login throws a
      // plain Error carrying throttle fields.
      if (err instanceof api.AuthError) {
        setError('用户名或密码错误')
      } else {
        setError(err.message)
        if (err.banned) startBanCountdown(err.retryAfter)
        // A captcha is now required (or the one we sent was wrong/consumed) —
        // fetch a fresh challenge so the user can retry.
        if (err.captchaRequired) await refreshCaptcha()
      }
    } finally {
      setBusy(false)
    }
  }

  const banned = banSeconds > 0
  const banMins = Math.ceil(banSeconds / 60)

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

        {captcha && !isSetup && (
          <label className="field">
            <span className="field-label">验证码</span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={refreshCaptcha}
                title="看不清？点击换一张"
                aria-label="换一张验证码"
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  cursor: 'pointer',
                  lineHeight: 0,
                  flex: '0 0 auto',
                }}
                dangerouslySetInnerHTML={{ __html: captcha.svg }}
              />
              <input
                id="mc-captcha"
                name="captcha"
                type="text"
                inputMode="numeric"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                autoComplete="off"
                placeholder="算一算结果"
                style={{ flex: 1 }}
              />
            </div>
          </label>
        )}

        {error && <div className="auth-error" role="alert">{error}</div>}

        <button
          type="submit"
          className="btn btn-primary auth-submit"
          disabled={busy || banned}
        >
          {banned
            ? `已锁定 · 约 ${banMins} 分钟后重试`
            : busy
              ? '请稍候…'
              : isSetup
                ? '创建账户并进入'
                : '登录'}
        </button>
      </form>
    </div>
  )
}
