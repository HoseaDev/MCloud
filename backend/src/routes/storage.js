// Storage settings routes. See docs/SPEC.md "Storage". Autoloaded.
// Manages multi-cloud provider configs, the active provider, and usage stats.
import { db, getSetting, setSetting } from '../db.js'
import { requireAuth } from '../lib/auth.js'
import { listDrivers, getActiveProvider, getDriver } from '../lib/storage.js'

const PROVIDERS = ['local', 's3', 'oss', 'cos', 'webdav']

// A provider is "configured" if its stored config_json has any keys
// (local needs no config, so it counts as always configured).
function isConfigured(provider) {
  if (provider === 'local') return true
  const row = db.prepare('SELECT config_json FROM storage_providers WHERE provider = ?').get(provider)
  if (!row) return false
  try {
    return Object.keys(JSON.parse(row.config_json) || {}).length > 0
  } catch {
    return false
  }
}

export default async function storageRoutes(fastify) {
  fastify.get('/api/storage/config', { preHandler: requireAuth }, async () => {
    const usedRow = db.prepare('SELECT COALESCE(SUM(file_size), 0) AS used FROM files').get()
    const total = Number(getSetting('quota_bytes', String(100 * 1024 * 1024 * 1024)))
    return {
      active_provider: getActiveProvider(),
      providers: PROVIDERS.map((provider) => ({ provider, configured: isConfigured(provider) })),
      usage: { used: Number(usedRow.used), total },
    }
  })

  fastify.put('/api/storage/active', { preHandler: requireAuth }, async (request, reply) => {
    const { provider } = request.body || {}
    if (!provider || !PROVIDERS.includes(provider)) {
      return reply.code(400).send({ error: '无效的存储提供方' })
    }
    if (!listDrivers().includes(provider)) {
      return reply.code(400).send({ error: `存储驱动未注册: ${provider}` })
    }
    setSetting('active_provider', provider)
    db.prepare('UPDATE storage_providers SET is_active = 0').run()
    db.prepare(
      `INSERT INTO storage_providers (provider, config_json, is_active) VALUES (?, '{}', 1)
       ON CONFLICT(provider) DO UPDATE SET is_active = 1`
    ).run(provider)
    return { active_provider: provider }
  })

  fastify.put('/api/storage/providers/:provider', { preHandler: requireAuth }, async (request, reply) => {
    const { provider } = request.params
    if (!PROVIDERS.includes(provider)) {
      return reply.code(400).send({ error: '无效的存储提供方' })
    }
    const { config } = request.body || {}
    if (config == null || typeof config !== 'object') {
      return reply.code(400).send({ error: 'config 必须是对象' })
    }
    const json = JSON.stringify(config)
    db.prepare(
      `INSERT INTO storage_providers (provider, config_json, is_active) VALUES (?, ?, 0)
       ON CONFLICT(provider) DO UPDATE SET config_json = excluded.config_json`
    ).run(provider, json)
    return { provider, configured: true }
  })

  fastify.post('/api/storage/test', { preHandler: requireAuth }, async (request, reply) => {
    const { provider, config } = request.body || {}
    if (!provider || !PROVIDERS.includes(provider)) {
      return reply.code(400).send({ error: '无效的存储提供方' })
    }
    if (!listDrivers().includes(provider)) {
      return reply.code(400).send({ error: `存储驱动未注册: ${provider}` })
    }
    try {
      // Build a driver instance bound to the supplied config and probe it.
      const driver = getDriver(provider)
      const result = await driver.test(config || {})
      return { ok: !!result?.ok, message: result?.message || '' }
    } catch (e) {
      return { ok: false, message: e?.message || '测试失败' }
    }
  })
}
