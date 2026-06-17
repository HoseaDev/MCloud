// Brute-force protection for /api/auth/login. Per-IP failed-attempt tracking,
// a self-contained SVG arithmetic captcha (no external service), and a timed
// auto-expiring IP ban. All state is in-memory: single-process, single-user
// app, and short ban windows mean a restart clearing state is acceptable.
//
// Tiers (per IP):
//   < CAPTCHA_AFTER failures → password only
//   ≥ CAPTCHA_AFTER failures → captcha also required
//   ≥ BAN_AFTER    failures → IP banned for BAN_MINUTES (auto-lifts)
//
// Tunable via env: MC_LOGIN_CAPTCHA_AFTER, MC_LOGIN_BAN_AFTER,
// MC_LOGIN_BAN_MINUTES, MC_LOGIN_WINDOW_MINUTES.
import { randomUUID } from 'node:crypto'

const num = (v, d) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : d
}

const CAPTCHA_AFTER = num(process.env.MC_LOGIN_CAPTCHA_AFTER, 3)
const BAN_AFTER = num(process.env.MC_LOGIN_BAN_AFTER, 8)
const BAN_MS = num(process.env.MC_LOGIN_BAN_MINUTES, 30) * 60_000
// Failures decay: after this long with no new failure, the counter resets.
const WINDOW_MS = num(process.env.MC_LOGIN_WINDOW_MINUTES, 15) * 60_000
const CAPTCHA_TTL_MS = 5 * 60_000

// ip  -> { count, last, bannedUntil }
const attempts = new Map()
// id  -> { answer, expires }
const captchas = new Map()

function stateOf(e, now) {
  const banned = e.bannedUntil > now
  return {
    failures: e.count,
    banned,
    retryAfter: banned ? Math.ceil((e.bannedUntil - now) / 1000) : 0,
    captchaRequired: banned || e.count >= CAPTCHA_AFTER,
  }
}

const empty = { failures: 0, banned: false, retryAfter: 0, captchaRequired: false }

// Current throttle state for an IP without mutating the counter (decays stale).
export function peek(ip) {
  const now = Date.now()
  const e = attempts.get(ip)
  if (!e) return empty
  if (e.bannedUntil <= now && now - e.last > WINDOW_MS) {
    attempts.delete(ip)
    return empty
  }
  return stateOf(e, now)
}

// Record a failed login for an IP; may trip the ban. Returns the new state.
export function recordFailure(ip) {
  const now = Date.now()
  let e = attempts.get(ip)
  if (!e || (e.bannedUntil <= now && now - e.last > WINDOW_MS)) {
    e = { count: 0, last: now, bannedUntil: 0 }
  }
  e.count += 1
  e.last = now
  if (e.count >= BAN_AFTER) e.bannedUntil = now + BAN_MS
  attempts.set(ip, e)
  return stateOf(e, now)
}

// Successful login clears the IP's slate.
export function recordSuccess(ip) {
  attempts.delete(ip)
}

// ---- captcha -------------------------------------------------------------

function renderSvg(text) {
  const W = 140
  const H = 48
  const colors = ['#2f6b4f', '#7a5c3e', '#b3541e', '#3a4a5c']
  const chars = text.split('')
  let body = ''
  chars.forEach((ch, i) => {
    const x = 16 + i * ((W - 28) / chars.length)
    const y = 30 + (Math.random() * 8 - 4)
    const rot = (Math.random() * 24 - 12).toFixed(1)
    const fill = colors[Math.floor(Math.random() * colors.length)]
    body += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="24" font-family="monospace" font-weight="700" fill="${fill}" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})">${ch}</text>`
  })
  for (let i = 0; i < 4; i++) {
    const c = () => (Math.random() * W).toFixed(0)
    const r = () => (Math.random() * H).toFixed(0)
    body += `<line x1="${c()}" y1="${r()}" x2="${c()}" y2="${r()}" stroke="#00000022" stroke-width="1"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="算术验证码"><rect width="${W}" height="${H}" rx="8" fill="#f4efe7"/>${body}</svg>`
}

// Issue a one-time arithmetic captcha. Returns { id, svg }; the answer is held
// server-side, keyed by id, and consumed (deleted) on the first check.
export function issueCaptcha() {
  const a = 1 + Math.floor(Math.random() * 9)
  const b = 1 + Math.floor(Math.random() * 9)
  const id = randomUUID()
  captchas.set(id, { answer: String(a + b), expires: Date.now() + CAPTCHA_TTL_MS })
  return { id, svg: renderSvg(`${a} + ${b} = ?`) }
}

// One-time check: always deletes the challenge, valid only if unexpired + match.
export function consumeCaptcha(id, answer) {
  if (!id) return false
  const c = captchas.get(id)
  if (!c) return false
  captchas.delete(id)
  if (c.expires < Date.now()) return false
  return String(answer ?? '').trim() === c.answer
}

// Periodic sweep of expired challenges and stale (unbanned, idle) IP entries.
const sweep = setInterval(() => {
  const now = Date.now()
  for (const [id, c] of captchas) if (c.expires < now) captchas.delete(id)
  for (const [ip, e] of attempts) {
    if (e.bannedUntil <= now && now - e.last > WINDOW_MS) attempts.delete(ip)
  }
}, 60_000)
sweep.unref?.()
