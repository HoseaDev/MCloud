// Auth routes. See docs/SPEC.md "Auth". Autoloaded by @fastify/autoload.
import {
  getUserCount,
  findUserByName,
  createUser,
  verifyPassword,
  setSession,
  clearSession,
  currentUser,
} from '../lib/auth.js'
import * as guard from '../lib/login-guard.js'

const banMessage = (retryAfter) =>
  `尝试过于频繁，请 ${Math.max(1, Math.ceil(retryAfter / 60))} 分钟后再试`

export default async function authRoutes(fastify) {
  // Issue a fresh captcha challenge and report this IP's current throttle state
  // so the login UI knows whether to show the captcha (or a ban notice).
  fastify.get('/api/auth/captcha', async (request) => {
    const st = guard.peek(request.ip)
    const c = guard.issueCaptcha()
    return {
      required: st.captchaRequired,
      banned: st.banned,
      retry_after: st.retryAfter,
      id: c.id,
      svg: c.svg,
    }
  })

  fastify.get('/api/auth/status', async (request) => {
    const user = currentUser(request)
    return {
      needs_setup: getUserCount() === 0,
      authenticated: !!user,
      username: user?.username,
    }
  })

  fastify.post('/api/auth/setup', async (request, reply) => {
    if (getUserCount() > 0) return reply.code(409).send({ error: '已存在用户，无法重复初始化' })
    const { username, password } = request.body || {}
    if (!username || !password) return reply.code(400).send({ error: '用户名和密码必填' })
    if (String(password).length < 6) return reply.code(400).send({ error: '密码至少 6 位' })
    const user = createUser(String(username).trim(), String(password))
    setSession(reply, user.id)
    return { username: user.username }
  })

  fastify.post('/api/auth/login', async (request, reply) => {
    const ip = request.ip
    const pre = guard.peek(ip)
    if (pre.banned) {
      return reply
        .code(429)
        .send({ error: banMessage(pre.retryAfter), banned: true, retry_after: pre.retryAfter })
    }

    const { username, password, captcha_id, captcha_answer } = request.body || {}
    if (!username || !password) {
      return reply.code(400).send({ error: '用户名和密码必填', captcha_required: pre.captchaRequired })
    }

    // Once the IP has crossed the threshold, a valid captcha gates the password
    // check — a wrong captcha short-circuits without counting as a try, so a
    // legit user mistyping it isn't pushed toward a ban.
    if (pre.captchaRequired && !guard.consumeCaptcha(captcha_id, captcha_answer)) {
      return reply.code(400).send({ error: '验证码错误，请重新输入', captcha_required: true })
    }

    const user = findUserByName(String(username).trim())
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      const st = guard.recordFailure(ip)
      if (st.banned) {
        return reply
          .code(429)
          .send({ error: banMessage(st.retryAfter), banned: true, retry_after: st.retryAfter })
      }
      return reply.code(401).send({ error: '用户名或密码错误', captcha_required: st.captchaRequired })
    }

    guard.recordSuccess(ip)
    setSession(reply, user.id)
    return { username: user.username }
  })

  fastify.post('/api/auth/logout', async (request, reply) => {
    clearSession(reply)
    return { ok: true }
  })

  fastify.get('/api/auth/me', async (request, reply) => {
    const user = currentUser(request)
    if (!user) return reply.code(401).send({ error: 'unauthorized' })
    return { username: user.username }
  })
}
