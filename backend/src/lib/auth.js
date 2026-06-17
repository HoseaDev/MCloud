// Single-user session auth. Signed cookie carries the user id; bcryptjs hashes
// the password. See docs/SPEC.md "Auth".
import bcrypt from 'bcryptjs'
import { db } from '../db.js'

export const SESSION_COOKIE = 'mc_session'

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10)
}
export function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash)
}

export function getUserCount() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n
}
export function findUserByName(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username)
}
export function findUserById(id) {
  return db.prepare('SELECT id, username, created_at FROM users WHERE id = ?').get(id)
}
export function createUser(username, password) {
  const now = new Date().toISOString()
  const info = db
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run(username, hashPassword(password), now)
  return { id: Number(info.lastInsertRowid), username, created_at: now }
}

export function setSession(reply, userId) {
  reply.setCookie(SESSION_COOKIE, String(userId), {
    signed: true,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days
  })
}
export function clearSession(reply) {
  reply.clearCookie(SESSION_COOKIE, { path: '/' })
}

// Returns the current user row or null. Reads + verifies the signed cookie.
export function currentUser(request) {
  const raw = request.cookies?.[SESSION_COOKIE]
  if (!raw) return null
  const unsigned = request.unsignCookie(raw)
  if (!unsigned.valid || !unsigned.value) return null
  return findUserById(Number(unsigned.value)) || null
}

// Fastify preHandler: 401 unless authenticated. Attaches request.user.
export function requireAuth(request, reply, done) {
  const user = currentUser(request)
  if (!user) {
    reply.code(401).send({ error: 'unauthorized' })
    return
  }
  request.user = user
  done()
}
