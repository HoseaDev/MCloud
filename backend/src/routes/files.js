// File routes. See docs/SPEC.md "Files". Autoloaded by @fastify/autoload.
// All object IO goes through the active storage driver so cloud backends work
// later unchanged. file_path is never exposed in API responses.
import { createWriteStream } from 'node:fs'
import { unlink, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { join, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { requireAuth } from '../lib/auth.js'
import { db, UPLOAD_DIR, THUMB_DIR } from '../db.js'
import { getDriver, getActiveProvider } from '../lib/storage.js'
import { fileTypeOf, extOf, subfolderFor } from '../lib/filetype.js'
import { generateThumbnail } from '../lib/thumbnail.js'

// Shape a DB row into the public File object — file_path stays internal.
function toFile(row) {
  return {
    id: row.id,
    filename: row.filename,
    original_filename: row.original_filename,
    file_type: row.file_type,
    mime_type: row.mime_type,
    file_size: row.file_size,
    storage_type: row.storage_type,
    has_thumbnail: !!row.thumbnail_path,
    created_at: row.created_at,
  }
}

// Ingest one already-staged tmp file: infer type, push to driver, thumbnail,
// insert the row. Returns the inserted file row. tmpPath is consumed by the
// driver's put() (moved); we clean it up on failure.
async function ingest({ tmpPath, originalName, mimeType, size }) {
  const fileType = fileTypeOf(originalName)
  const ext = extOf(originalName)
  const uniqueName = ext ? `${randomUUID()}.${ext}` : randomUUID()
  const key = `${subfolderFor(fileType)}/${uniqueName}`

  // Generate the thumbnail from the tmp file BEFORE put() moves it.
  let thumbnailPath = null
  if (fileType === 'image' || fileType === 'video') {
    const dest = join(THUMB_DIR, `${uniqueName}.jpg`)
    thumbnailPath = await generateThumbnail(tmpPath, fileType, dest)
  }

  const storageType = getActiveProvider()
  try {
    await getDriver().put(tmpPath, key)
  } catch (e) {
    await unlink(tmpPath).catch(() => {})
    if (thumbnailPath) await unlink(thumbnailPath).catch(() => {})
    throw e
  }

  const now = new Date().toISOString()
  const info = db
    .prepare(
      `INSERT INTO files
       (filename, original_filename, file_type, mime_type, file_size, file_path, thumbnail_path, storage_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(uniqueName, originalName, fileType, mimeType || null, size, key, thumbnailPath, storageType, now)

  return {
    file_id: Number(info.lastInsertRowid),
    original_filename: originalName,
    file_type: fileType,
    storage_type: storageType,
  }
}

export default async function fileRoutes(fastify) {
  // GET /api/files — paginated list with type filter / search / sort.
  fastify.get('/api/files', { preHandler: requireAuth }, async (request) => {
    const q = request.query || {}
    const page = Math.max(1, parseInt(q.page) || 1)
    const perPage = Math.min(200, Math.max(1, parseInt(q.per_page) || 24))

    const SORT_COLS = ['created_at', 'filename', 'file_size', 'file_type']
    const sortBy = SORT_COLS.includes(q.sort_by) ? q.sort_by : 'created_at'
    const sortOrder = String(q.sort_order).toLowerCase() === 'asc' ? 'ASC' : 'DESC'

    const where = []
    const params = []
    if (q.type) {
      where.push('file_type = ?')
      params.push(String(q.type))
    }
    if (q.search) {
      where.push('original_filename LIKE ?')
      params.push(`%${String(q.search)}%`)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const total = db.prepare(`SELECT COUNT(*) AS n FROM files ${whereSql}`).get(...params).n
    const rows = db
      .prepare(
        `SELECT * FROM files ${whereSql} ORDER BY ${sortBy} ${sortOrder} LIMIT ? OFFSET ?`
      )
      .all(...params, perPage, (page - 1) * perPage)

    return {
      files: rows.map(toFile),
      total,
      pages: Math.max(1, Math.ceil(total / perPage)),
      current_page: page,
    }
  })

  // POST /api/upload — multipart, one or more `file` parts.
  fastify.post('/api/upload', { preHandler: requireAuth }, async (request, reply) => {
    if (!request.isMultipart()) return reply.code(400).send({ error: '需要 multipart 上传' })

    const uploaded = []
    for await (const part of request.parts()) {
      if (part.type !== 'file') continue // ignore stray non-file fields
      const tmpPath = join(UPLOAD_DIR, `tmp-${randomUUID()}`)
      await pipeline(part.file, createWriteStream(tmpPath))
      if (part.file.truncated) {
        // exceeded the multipart fileSize limit
        await unlink(tmpPath).catch(() => {})
        return reply.code(413).send({ error: '文件超过大小上限' })
      }
      const { size } = await stat(tmpPath)
      uploaded.push(
        await ingest({
          tmpPath,
          originalName: part.filename,
          mimeType: part.mimetype,
          size,
        })
      )
    }

    if (uploaded.length === 0) return reply.code(400).send({ error: '未收到文件' })
    return { uploaded }
  })

  // POST /api/upload-from-url — fetch a remote URL through the same pipeline.
  fastify.post('/api/upload-from-url', { preHandler: requireAuth }, async (request, reply) => {
    const { url } = request.body || {}
    if (!url) return reply.code(400).send({ error: 'url 必填' })

    let res
    try {
      res = await fetch(url)
    } catch {
      return reply.code(400).send({ error: '无法获取该 URL' })
    }
    if (!res.ok || !res.body) return reply.code(400).send({ error: `获取失败 (${res.status})` })

    // Derive a name from the URL path; fall back to the content-type extension.
    let originalName = ''
    try {
      originalName = decodeURIComponent(new URL(url).pathname.split('/').pop() || '')
    } catch {
      originalName = ''
    }
    if (!originalName || !extname(originalName)) originalName = originalName || 'download'

    const tmpPath = join(UPLOAD_DIR, `tmp-${randomUUID()}`)
    try {
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmpPath))
    } catch (e) {
      await unlink(tmpPath).catch(() => {})
      return reply.code(400).send({ error: '下载失败' })
    }
    const { size } = await stat(tmpPath)

    return ingest({
      tmpPath,
      originalName,
      mimeType: res.headers.get('content-type'),
      size,
    })
  })

  // GET /api/files/:id — local streams directly; cloud 302s to a signed URL.
  fastify.get('/api/files/:id', { preHandler: requireAuth }, async (request, reply) => {
    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(request.params.id))
    if (!row) return reply.code(404).send({ error: '文件不存在' })

    const driver = getDriver(row.storage_type)
    const url = await driver.getUrl(row.file_path)
    if (url) return reply.redirect(url, 302)

    reply.header('Content-Type', row.mime_type || 'application/octet-stream')
    reply.header(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(row.original_filename)}`
    )
    return reply.send(driver.getStream(row.file_path))
  })

  // GET /api/files/:id/thumbnail — send the local thumbnail file or 404.
  fastify.get('/api/files/:id/thumbnail', { preHandler: requireAuth }, async (request, reply) => {
    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(request.params.id))
    if (!row || !row.thumbnail_path) return reply.code(404).send({ error: '无缩略图' })
    try {
      await stat(row.thumbnail_path)
    } catch {
      return reply.code(404).send({ error: '无缩略图' })
    }
    reply.header('Content-Type', 'image/jpeg')
    const { createReadStream } = await import('node:fs')
    return reply.send(createReadStream(row.thumbnail_path))
  })

  // DELETE /api/files/:id — remove cloud/local object, thumbnail, and DB row.
  fastify.delete('/api/files/:id', { preHandler: requireAuth }, async (request, reply) => {
    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(request.params.id))
    if (!row) return reply.code(404).send({ error: '文件不存在' })

    await getDriver(row.storage_type)
      .delete(row.file_path)
      .catch(() => {})
    if (row.thumbnail_path) await unlink(row.thumbnail_path).catch(() => {})
    db.prepare('DELETE FROM files WHERE id = ?').run(row.id) // cascades shares

    return { ok: true }
  })
}
