// Share routes. See docs/SPEC.md "Share". Owner-side routes require auth;
// the /api/shared/* routes are PUBLIC (no auth) so links work anonymously.
import { randomUUID } from 'node:crypto'
import { requireAuth } from '../lib/auth.js'
import { db } from '../db.js'
import { getDriver } from '../lib/storage.js'

// Time-only check: shares are limited by expiry only (no access-count cap).
function isTimeExpired(share) {
  return !!(share.expires_at && new Date(share.expires_at).getTime() <= Date.now())
}

// Types we must never render inline on our own origin — serving attacker-
// controlled HTML/SVG inline would let it run scripts in MCloud's origin.
// These are forced to download instead.
const NO_INLINE = new Set(['text/html', 'application/xhtml+xml', 'image/svg+xml'])

// Minimal standalone page shown when a public link is dead/missing (the share
// link is the raw file itself, so there is no SPA shell to fall back to).
function deadShareHtml(msg) {
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>MCloud</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f4efe7;color:#3a3a37">
<div style="min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px">
<div><div style="font-weight:700;font-size:18px;margin-bottom:8px">MCloud</div>
<h1 style="font-size:20px;margin:8px 0">${msg}</h1>
<p style="color:#8a857c">这个分享链接已失效或不存在。</p></div></div></body></html>`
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

  // GET /api/shares — owner overview: every share across all files, with the
  // file's metadata, newest first.
  fastify.get('/api/shares', { preHandler: requireAuth }, async () => {
    const shares = db
      .prepare(
        `SELECT s.id, s.token, s.expires_at, s.max_access, s.access_count, s.created_at,
                s.file_id, f.original_filename, f.file_type, f.file_size
         FROM shares s
         JOIN files f ON f.id = s.file_id
         ORDER BY s.created_at DESC`
      )
      .all()
    return { shares }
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

  // GET /shared/:token — THE public share link. Serves the raw file so the
  // browser renders it natively, full-tab (image/video/audio/text/pdf), with no
  // MCloud chrome around it. Non-renderable types download. Limited by expiry
  // only. NOTE: not under /api — it is the user-facing link itself.
  fastify.get('/shared/:token', async (request, reply) => {
    const share = db.prepare('SELECT * FROM shares WHERE token = ?').get(request.params.token)
    if (!share || isTimeExpired(share)) {
      return reply
        .code(share ? 410 : 404)
        .type('text/html; charset=utf-8')
        .send(deadShareHtml(share ? '链接已过期' : '链接不存在'))
    }
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(share.file_id)
    if (!file) {
      return reply.code(404).type('text/html; charset=utf-8').send(deadShareHtml('文件不存在'))
    }

    const driver = getDriver(file.storage_type)
    const presigned = await driver.getUrl(file.file_path)
    if (presigned) return reply.redirect(presigned, 302)

    const mime = file.mime_type || 'application/octet-stream'
    const disposition = NO_INLINE.has(mime) ? 'attachment' : 'inline'
    reply.header('X-Content-Type-Options', 'nosniff') // defense against MIME sniffing
    reply.header('Content-Type', mime)
    reply.header(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(file.original_filename)}`
    )
    return reply.send(driver.getStream(file.file_path))
  })

  // GET /api/shared/:token/download — force a download (attachment). Used by the
  // "直链下载" copy format. Records the download count (display only, no cap).
  fastify.get('/api/shared/:token/download', async (request, reply) => {
    const share = db.prepare('SELECT * FROM shares WHERE token = ?').get(request.params.token)
    if (!share) return reply.code(404).send({ error: '分享不存在' })
    if (isTimeExpired(share)) return reply.code(410).send({ error: '分享已过期' })

    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(share.file_id)
    if (!file) return reply.code(404).send({ error: '文件不存在' })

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
