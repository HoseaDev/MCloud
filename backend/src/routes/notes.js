// Notes routes (笔记). See docs/SPEC.md "Notes". Autoloaded by @fastify/autoload.
import { db } from '../db.js'
import { requireAuth } from '../lib/auth.js'

// Normalize a DB row into the API `note` shape (it already matches 1:1).
function toNote(row) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: row.tags,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export default async function notesRoutes(fastify) {
  // GET /api/notes — paginated, optional search over title/content.
  fastify.get('/api/notes', { preHandler: requireAuth }, async (request) => {
    const page = Math.max(1, Number(request.query.page) || 1)
    const perPage = Math.max(1, Number(request.query.per_page) || 24)
    const search = (request.query.search || '').trim()

    let where = ''
    const params = []
    if (search) {
      where = 'WHERE title LIKE ? OR content LIKE ?'
      const like = `%${search}%`
      params.push(like, like)
    }

    const total = db.prepare(`SELECT COUNT(*) AS n FROM notes ${where}`).get(...params).n
    const rows = db
      .prepare(
        `SELECT * FROM notes ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, perPage, (page - 1) * perPage)

    return {
      notes: rows.map(toNote),
      total,
      pages: Math.max(1, Math.ceil(total / perPage)),
      current_page: page,
    }
  })

  // POST /api/notes — create a note.
  fastify.post('/api/notes', { preHandler: requireAuth }, async (request) => {
    const { title, content, tags } = request.body || {}
    const now = new Date().toISOString()
    const info = db
      .prepare(
        'INSERT INTO notes (title, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(String(title ?? ''), String(content ?? ''), String(tags ?? ''), now, now)
    const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(info.lastInsertRowid))
    return toNote(row)
  })

  // GET /api/notes/:id — single note.
  fastify.get('/api/notes/:id', { preHandler: requireAuth }, async (request, reply) => {
    const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(request.params.id))
    if (!row) return reply.code(404).send({ error: '笔记不存在' })
    return toNote(row)
  })

  // PUT /api/notes/:id — partial update; always bumps updated_at.
  fastify.put('/api/notes/:id', { preHandler: requireAuth }, async (request, reply) => {
    const id = Number(request.params.id)
    const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(id)
    if (!row) return reply.code(404).send({ error: '笔记不存在' })

    const { title, content, tags } = request.body || {}
    const now = new Date().toISOString()
    db.prepare(
      'UPDATE notes SET title = ?, content = ?, tags = ?, updated_at = ? WHERE id = ?'
    ).run(
      title !== undefined ? String(title) : row.title,
      content !== undefined ? String(content) : row.content,
      tags !== undefined ? String(tags) : row.tags,
      now,
      id
    )
    return toNote(db.prepare('SELECT * FROM notes WHERE id = ?').get(id))
  })

  // DELETE /api/notes/:id
  fastify.delete('/api/notes/:id', { preHandler: requireAuth }, async (request, reply) => {
    const info = db.prepare('DELETE FROM notes WHERE id = ?').run(Number(request.params.id))
    if (info.changes === 0) return reply.code(404).send({ error: '笔记不存在' })
    return { ok: true }
  })
}
