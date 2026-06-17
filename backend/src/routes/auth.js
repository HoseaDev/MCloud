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

export default async function authRoutes(fastify) {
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
    const { username, password } = request.body || {}
    if (!username || !password) return reply.code(400).send({ error: '用户名和密码必填' })
    const user = findUserByName(String(username).trim())
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return reply.code(401).send({ error: '用户名或密码错误' })
    }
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
