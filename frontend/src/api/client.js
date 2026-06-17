// Thin fetch wrapper around the MCloud Fastify /api/* endpoints (see docs/SPEC.md).
// Auth is signed-cookie session based, so every call sends credentials.
// In dev, Vite proxies /api → Fastify on :5001 (see vite.config.js).

class AuthError extends Error {}

async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    redirect: 'manual', // a redirect to /login means "not authenticated"
    ...options,
  })

  // Unauthenticated requests return 401 (per SPEC) — or, with a configured
  // login_view, a 3xx-redirect surfaced as opaqueredirect under
  // redirect:manual. Treat all of these as "needs login" so the UI shows the
  // login gate, not a raw error.
  if (
    res.type === 'opaqueredirect' ||
    res.status === 401 ||
    res.status === 403 ||
    (res.status >= 300 && res.status < 400)
  ) {
    throw new AuthError('需要登录')
  }

  const isJson = (res.headers.get('content-type') || '').includes('application/json')
  const body = isJson ? await res.json() : null

  if (!res.ok) {
    const msg = (body && (body.error || body.message)) || `请求失败 (${res.status})`
    const err = new Error(msg)
    err.status = res.status
    throw err
  }
  return body
}

function jsonBody(method, data) {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
}

export const api = {
  AuthError,

  // ---------- auth ----------
  authStatus() {
    return request('/api/auth/status')
  },
  setup({ username, password }) {
    return request('/api/auth/setup', jsonBody('POST', { username, password }))
  },
  // Fetch a captcha challenge + this IP's throttle state (required/banned).
  getCaptcha() {
    return request('/api/auth/captcha')
  },
  // Login has its own fetch (not the shared `request`) so a 401/429 carries the
  // throttle fields back to the UI instead of collapsing into a generic
  // AuthError. Thrown errors expose .captchaRequired / .banned / .retryAfter.
  async login({ username, password, captchaId, captchaAnswer } = {}) {
    const res = await fetch('/api/auth/login', {
      credentials: 'include',
      ...jsonBody('POST', {
        username,
        password,
        captcha_id: captchaId,
        captcha_answer: captchaAnswer,
      }),
    })
    const body = await res.json().catch(() => null)
    if (res.ok) return body
    const err = new Error((body && body.error) || `登录失败 (${res.status})`)
    err.status = res.status
    err.captchaRequired = !!(body && body.captcha_required)
    err.banned = !!(body && body.banned)
    err.retryAfter = (body && body.retry_after) || 0
    throw err
  },
  logout() {
    return request('/api/auth/logout', { method: 'POST' })
  },
  me() {
    return request('/api/auth/me')
  },

  // ---------- files ----------
  listFiles({ page = 1, perPage = 24, type, search, sortBy, sortOrder } = {}) {
    const q = new URLSearchParams({ page, per_page: perPage })
    if (type) q.set('type', type)
    if (search) q.set('search', search)
    if (sortBy) q.set('sort_by', sortBy)
    if (sortOrder) q.set('sort_order', sortOrder)
    return request(`/api/files?${q.toString()}`)
  },

  deleteFile(id) {
    return request(`/api/files/${id}`, { method: 'DELETE' })
  },

  // ---------- share ----------
  // All shares across every file (owner overview for the 分享 page).
  listAllShares() {
    return request('/api/shares')
  },
  createShare(id, { expiresHours = 168, maxAccess = 0 } = {}) {
    return request(`/api/files/${id}/share`, jsonBody('POST', { expires_hours: expiresHours, max_access: maxAccess }))
  },
  listShares(id) {
    return request(`/api/files/${id}/shares`)
  },
  deleteShare(id) {
    return request(`/api/shares/${id}`, { method: 'DELETE' })
  },

  // ---------- notes ----------
  listNotes({ page = 1, perPage = 24, search } = {}) {
    const q = new URLSearchParams({ page, per_page: perPage })
    if (search) q.set('search', search)
    return request(`/api/notes?${q.toString()}`)
  },
  getNote(id) {
    return request(`/api/notes/${id}`)
  },
  createNote({ title, content, tags }) {
    return request('/api/notes', jsonBody('POST', { title, content, tags }))
  },
  updateNote(id, { title, content, tags }) {
    return request(`/api/notes/${id}`, jsonBody('PUT', { title, content, tags }))
  },
  deleteNote(id) {
    return request(`/api/notes/${id}`, { method: 'DELETE' })
  },

  // ---------- moments ----------
  listMoments({ page = 1, perPage = 24 } = {}) {
    const q = new URLSearchParams({ page, per_page: perPage })
    return request(`/api/moments?${q.toString()}`)
  },
  deleteMoment(id) {
    return request(`/api/moments/${id}`, { method: 'DELETE' })
  },
  // Create a moment: plain text, or text + file attachments (multipart).
  // Uses XHR so we can surface upload progress for attachments.
  createMoment({ content, files } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      const form = new FormData()
      form.append('content', content ?? '')
      for (const f of files || []) form.append('file', f)
      xhr.open('POST', '/api/moments')
      xhr.withCredentials = true
      xhr.onload = () => {
        let data = null
        try {
          data = JSON.parse(xhr.responseText)
        } catch {
          /* non-JSON (likely a login redirect) */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else if (xhr.status === 401 || xhr.status === 403 || (xhr.status >= 300 && xhr.status < 400))
          reject(new AuthError('需要登录'))
        else reject(new Error((data && data.error) || `发布失败 (${xhr.status})`))
      }
      xhr.onerror = () => reject(new Error('网络错误，发布失败'))
      xhr.send(form)
    })
  },

  // ---------- storage ----------
  storageConfig() {
    return request('/api/storage/config')
  },
  setActiveProvider(provider) {
    return request('/api/storage/active', jsonBody('PUT', { provider }))
  },
  setProviderConfig(provider, config) {
    return request(`/api/storage/providers/${provider}`, jsonBody('PUT', { config }))
  },
  testStorage(provider, config) {
    return request('/api/storage/test', jsonBody('POST', { provider, config }))
  },

  // ---------- upload ----------
  // Upload uses XHR for progress (fetch has no upload progress event).
  uploadFile(file, { onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      const form = new FormData()
      form.append('file', file)
      xhr.open('POST', '/api/upload')
      xhr.withCredentials = true
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
      }
      xhr.onload = () => {
        let data = null
        try {
          data = JSON.parse(xhr.responseText)
        } catch {
          /* non-JSON (likely a login redirect) */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data)
        else if (xhr.status === 401 || xhr.status === 403 || (xhr.status >= 300 && xhr.status < 400))
          reject(new AuthError('需要登录'))
        else reject(new Error((data && data.error) || `上传失败 (${xhr.status})`))
      }
      xhr.onerror = () => reject(new Error('网络错误，上传失败'))
      xhr.send(form)
    })
  },
}

// File URLs (used directly in <img>/<a>, browser sends cookie automatically).
export const fileUrl = (id) => `/api/files/${id}`
export const thumbUrl = (id) => `/api/files/${id}/thumbnail`
