import { useCallback, useEffect, useState } from 'react'
import { api } from './api/client'
import Sidebar from './components/Sidebar'
import FilesPage from './pages/FilesPage'
import NotesPage from './pages/NotesPage'
import MomentsPage from './pages/MomentsPage'
import StorageSettingsPage from './pages/StorageSettingsPage'
import SharedPage from './pages/SharedPage'
import AuthGate from './pages/AuthGate'

// Parse a public /shared/:token path. This page renders WITHOUT auth, so it
// short-circuits the whole app shell.
function sharedToken() {
  const m = window.location.pathname.match(/^\/shared\/([^/]+)\/?$/)
  return m ? decodeURIComponent(m[1]) : null
}

export default function App() {
  const token = sharedToken()
  if (token) return <SharedPage token={token} />
  return <AppShell />
}

function AppShell() {
  const [active, setActive] = useState('files')
  // auth: 'loading' | 'setup' | 'login' | 'in'
  const [auth, setAuth] = useState('loading')
  const [usage, setUsage] = useState(null)

  const refreshUsage = useCallback(() => {
    api
      .storageConfig()
      .then((cfg) => {
        if (cfg?.usage) setUsage(cfg.usage)
      })
      .catch(() => {
        /* non-fatal: sidebar just hides the usage bar */
      })
  }, [])

  const checkStatus = useCallback(async () => {
    try {
      const s = await api.authStatus()
      if (s.needs_setup) setAuth('setup')
      else if (s.authenticated) setAuth('in')
      else setAuth('login')
    } catch {
      // status itself is public; a failure here means "not logged in".
      setAuth('login')
    }
  }, [])

  useEffect(() => {
    checkStatus()
  }, [checkStatus])

  useEffect(() => {
    if (auth === 'in') refreshUsage()
  }, [auth, refreshUsage])

  const handleAuthError = useCallback(() => setAuth('login'), [])

  async function handleLogout() {
    try {
      await api.logout()
    } catch {
      /* ignore — we drop to the login screen regardless */
    }
    setAuth('login')
    setActive('files')
  }

  if (auth === 'loading') {
    return (
      <div className="auth-gate">
        <div className="auth-card">
          <span className="logo lg">M</span>
          <p className="auth-sub">正在进入你的私人空间…</p>
        </div>
      </div>
    )
  }

  if (auth === 'setup' || auth === 'login') {
    return <AuthGate mode={auth} onAuthed={() => setAuth('in')} />
  }

  return (
    <div className="shell">
      <Sidebar active={active} onNavigate={setActive} usage={usage} onLogout={handleLogout} />
      <main className="content">
        {active === 'files' && <FilesPage onAuthError={handleAuthError} />}
        {active === 'notes' && <NotesPage onAuthError={handleAuthError} />}
        {active === 'moments' && <MomentsPage onAuthError={handleAuthError} />}
        {active === 'shares' && <StorageSettingsPage onAuthError={handleAuthError} />}
        {active === 'settings' && <StorageSettingsPage onAuthError={handleAuthError} />}
      </main>
    </div>
  )
}
