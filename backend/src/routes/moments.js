// Moments routes (随心记录,时间流). See docs/SPEC.md "Moments".
// Attachments are uploaded self-contained here (no dependency on files.js):
// stream → tmp → driver.put → insert files row → insert moment_attachments.
import { createWriteStream, statSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { db } from '../db.js'
import { requireAuth } from '../lib/auth.js'
import { getDriver, getActiveProvider } from '../lib/storage.js'
import { fileTypeOf, extOf, subfolderFor } from '../lib/filetype.js'

// Build a Moment object: the row + its attachments joined to files.
function toMoment(row) {
  const attachments = db
    .prepare(
      `SELECT f.id AS file_id, f.original_filename, f.file_type, f.thumbnail_path
         FROM moment_attachments ma
         JOIN files f ON f.id = ma.file_id
        WHERE ma.moment_id = ?
        ORDER BY ma.id ASC`
    )
    .all(row.id)
    .map((a) => ({
      file_id: a.file_id,
      original_filename: a.original_filename,
      file_type: a.file_type,
      has_thumbnail: !!a.thumbnail_path,
    }))
  return { id: row.id, content: row.content, created_at: row.created_at, attachments }
}

// Persist one uploaded part: tmp → driver.put → files row. Returns file id.
async function saveAttachment(part) {
  const original = part.filename || 'file'
  const ext = extOf(original)
  const type = fileTypeOf(original)
  const filename = ext ? `${randomUUID()}.${ext}` : randomUUID()
  const key = `${subfolderFor(type)}/${filename}`

  // Stream the part to a temp file first so the driver can move/upload it.
  const tmp = join(tmpdir(), `mc-moment-${randomUUID()}`)
  await pipeline(part.file, createWriteStream(tmp))

  let size = 0
  try {
    size = statSync(tmp).size
  } catch {
    size = 0
  }

  const provider = getActiveProvider()
  await getDriver().put(tmp, key)

  const now = new Date().toISOString()
  const info = db
    .prepare(
      `INSERT INTO files
         (filename, original_filename, file_type, mime_type, file_size, file_path, thumbnail_path, storage_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    )
    .run(filename, original, type, part.mimetype || null, size, key, provider, now)
  return Number(info.lastInsertRowid)
}

export default async function momentsRoutes(fastify) {
  // GET /api/moments — created_at DESC, paginated; each with attachments.
  fastify.get('/api/moments', { preHandler: requireAuth }, async (request) => {
    const page = Math.max(1, Number(request.query.page) || 1)
    const perPage = Math.max(1, Number(request.query.per_page) || 24)

    const total = db.prepare('SELECT COUNT(*) AS n FROM moments').get().n
    const rows = db
      .prepare('SELECT * FROM moments ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?')
      .all(perPage, (page - 1) * perPage)

    return {
      moments: rows.map(toMoment),
      total,
      pages: Math.max(1, Math.ceil(total / perPage)),
      current_page: page,
    }
  })

  // POST /api/moments — JSON {content} OR multipart (content + multiple file parts).
  fastify.post('/api/moments', { preHandler: requireAuth }, async (request, reply) => {
    let content = ''
    const fileIds = []

    if (request.isMultipart()) {
      // Mixed parts: collect the `content` field and persist every `file` part.
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (part.fieldname === 'file') {
            fileIds.push(await saveAttachment(part))
          } else {
            // Drain unexpected file parts so the request can finish.
            part.file.resume()
          }
        } else if (part.fieldname === 'content') {
          content = String(part.value ?? '')
        }
      }
    } else {
      content = String((request.body || {}).content ?? '')
    }

    if (!content && fileIds.length === 0) {
      return reply.code(400).send({ error: '内容和附件至少其一' })
    }

    const now = new Date().toISOString()
    const info = db
      .prepare('INSERT INTO moments (content, created_at) VALUES (?, ?)')
      .run(content, now)
    const momentId = Number(info.lastInsertRowid)

    const link = db.prepare('INSERT INTO moment_attachments (moment_id, file_id) VALUES (?, ?)')
    for (const fid of fileIds) link.run(momentId, fid)

    const row = db.prepare('SELECT * FROM moments WHERE id = ?').get(momentId)
    return toMoment(row)
  })

  // DELETE /api/moments/:id — best-effort remove underlying objects, then cascade.
  fastify.delete('/api/moments/:id', { preHandler: requireAuth }, async (request, reply) => {
    const id = Number(request.params.id)
    const moment = db.prepare('SELECT id FROM moments WHERE id = ?').get(id)
    if (!moment) return reply.code(404).send({ error: '记录不存在' })

    // Delete the underlying file objects + rows. FK ON DELETE CASCADE clears the
    // moment_attachments links when either the moment or the file is removed.
    const files = db
      .prepare(
        `SELECT f.id, f.file_path, f.storage_type
           FROM moment_attachments ma
           JOIN files f ON f.id = ma.file_id
          WHERE ma.moment_id = ?`
      )
      .all(id)
    for (const f of files) {
      try {
        await getDriver(f.storage_type).delete(f.file_path)
      } catch {
        // best-effort; keep deleting the rest
      }
      db.prepare('DELETE FROM files WHERE id = ?').run(f.id)
    }

    db.prepare('DELETE FROM moments WHERE id = ?').run(id)
    return { ok: true }
  })
}
