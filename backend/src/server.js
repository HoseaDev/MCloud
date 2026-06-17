// MCloud backend — Fastify + node:sqlite. See docs/SPEC.md.
// Route modules in src/routes/ are auto-registered; storage drivers in
// src/storage/ self-register. Agents add files in those dirs without touching
// this file.
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import autoload from '@fastify/autoload'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import './db.js' // initialize schema on boot
import { loadDrivers } from './lib/storage.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
// 5001 not 5000: macOS Control Center / AirPlay Receiver squats *:5000.
const PORT = Number(process.env.PORT || 5001)
const HOST = process.env.HOST || '127.0.0.1'
const COOKIE_SECRET =
  process.env.MC_COOKIE_SECRET || 'dev-insecure-secret-change-me-in-production-please'

// Behind a reverse proxy (Caddy/nginx/Traefik), set MC_TRUST_PROXY=true so
// request.ip reflects the real client (X-Forwarded-For) — the login throttle
// keys on it. Leave false when exposing the port directly.
const TRUST_PROXY = ['true', '1'].includes(String(process.env.MC_TRUST_PROXY).toLowerCase())

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL || 'info' },
  bodyLimit: 50 * 1024 * 1024,
  trustProxy: TRUST_PROXY,
})

await app.register(cookie, { secret: COOKIE_SECRET })
await app.register(multipart, {
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2 GB
})

// Load storage drivers (local + any the storage agent added).
await loadDrivers()

// Auto-register every route module in src/routes/.
await app.register(autoload, { dir: join(__dirname, 'routes') })

// Production: serve the built React SPA with a history-API fallback.
const FRONTEND_DIST = join(__dirname, '..', '..', 'frontend', 'dist')
if (existsSync(FRONTEND_DIST)) {
  await app.register(fastifyStatic, { root: FRONTEND_DIST })
  app.setNotFoundHandler((request, reply) => {
    if (request.raw.url?.startsWith('/api/')) return reply.code(404).send({ error: 'not found' })
    return reply.sendFile('index.html')
  })
}

app.get('/health', async () => ({ ok: true }))

try {
  await app.listen({ port: PORT, host: HOST })
  console.log(`MCloud backend on http://${HOST}:${PORT}`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
