// Share routes. See docs/SPEC.md "Share". Owner-side routes require auth;
// the /api/shared/* routes are PUBLIC (no auth) so links work anonymously.
import { randomUUID } from 'node:crypto'
import { requireAuth } from '../lib/auth.js'
import { db } from '../db.js'
import { getDriver } from '../lib/storage.js'

// A share is dead when past expires_at, OR when max_access>0 and reached.
function isExpired(share) {
  if (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) return true
  if (share.max_access > 0 && share.access_count >= share.max_access) return true
  return false
}

export default async function shareRoutes(fastify) {
  // POST /api/files/:id/share — mint a share token for a file.
  fastify.post('/api/files/:id/share', { preHandler: requireAuth }, async (request, reply) => {
    const file = db.prepare('SELECT id FROM files WHERE id = ?').get(Number(request.params.id))
    if (!file) return reply.code(404).send({ error: '文件不存在' })

    const body = request.body || {}
    const expiresHours = body.expires_hours == null ? 168 : Number(body.expires_hours)
    const maxAccess = body.max_access == null ? 0 : Number(body.max_access)
    if (!Number.isFinite(expiresHours) || expiresHours < 0)
      return reply.code(400).send({ error: 'expires_hours 非法' })
    if (!Number.isFinite(maxAccess) || maxAccess < 0)
      return reply.code(400).send({ error: 'max_access 非法' })

    // 0 = permanent → null expires_at.
    const expiresAt =
      expiresHours === 0 ? null : new Date(Date.now() + expiresHours * 3600 * 1000).toISOString()
    const token = randomUUID()
    const now = new Date().toISOString()

    db.prepare(
      `INSERT INTO shares (file_id, token, expires_at, max_access, access_count, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(file.id, token, expiresAt, maxAccess, now)

    return { token, url: `/shared/${token}`, expires_at: expiresAt }
  })

  // GET /api/files/:id/shares — list shares for a file.
  fastify.get('/api/files/:id/shares', { preHandler: requireAuth }, async (request, reply) => {
    const file = db.prepare('SELECT id FROM files WHERE id = ?').get(Number(request.params.id))
    if (!file) return reply.code(404).send({ error: '文件不存在' })
    const shares = db
      .prepare(
        `SELECT id, token, expires_at, max_access, access_count, created_at
         FROM shares WHERE file_id = ? ORDER BY created_at DESC`
      )
      .all(file.id)
    return { shares }
  })

  // DELETE /api/shares/:id — revoke a share.
  fastify.delete('/api/shares/:id', { preHandler: requireAuth }, async (request, reply) => {
    const info = db.prepare('DELETE FROM shares WHERE id = ?').run(Number(request.params.id))
    if (info.changes === 0) return reply.code(404).send({ error: '分享不存在' })
    return { ok: true }
  })

  // GET /api/shared/:token — PUBLIC metadata. 410 when expired/exhausted.
  fastify.get('/api/shared/:token', async (request, reply) => {
    const share = db.prepare('SELECT * FROM shares WHERE token = ?').get(request.params.token)
    if (!share) return reply.code(404).send({ error: '分享不存在' })
    if (isExpired(share)) return reply.code(410).send({ error: '分享已过期或已达访问上限' })

    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(share.file_id)
    if (!file) return reply.code(404).send({ error: '文件不存在' })

    return {
      original_filename: file.original_filename,
      file_size: file.file_size,
      file_type: file.file_type,
      has_thumbnail: !!file.thumbnail_path,
    }
  })

  // GET /api/shared/:token/download — PUBLIC download; counts each access.
  fastify.get('/api/shared/:token/download', async (request, reply) => {
    const share = db.prepare('SELECT * FROM shares WHERE token = ?').get(request.params.token)
    if (!share) return reply.code(404).send({ error: '分享不存在' })
    if (isExpired(share)) return reply.code(410).send({ error: '分享已过期或已达访问上限' })

    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(share.file_id)
    if (!file) return reply.code(404).send({ error: '文件不存在' })

    // Count this access first so concurrent/limit checks stay consistent.
    db.prepare('UPDATE shares SET access_count = access_count + 1 WHERE id = ?').run(share.id)

    const driver = getDriver(file.storage_type)
    const url = await driver.getUrl(file.file_path)
    if (url) return reply.redirect(url, 302)

    reply.header('Content-Type', file.mime_type || 'application/octet-stream')
    reply.header(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.original_filename)}`
    )
    return reply.send(driver.getStream(file.file_path))
  })
}
