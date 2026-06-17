// Pluggable storage. Drivers self-register by importing storage/*.js at boot
// (loadDrivers below). This lets the E5 agent add storage/s3.js etc. WITHOUT
// editing this file — it just calls registerDriver() at module top-level.
//
// StorageDriver interface (see docs/SPEC.md):
//   put(localTmpPath, key)  -> Promise<{ key }>   move/copy/upload the object
//   getStream(key)          -> ReadableStream | null   (local only; cloud uses getUrl)
//   getUrl(key)             -> Promise<string|null>   signed URL (null for local)
//   delete(key)             -> Promise<void>
//   test(config)            -> Promise<{ ok, message }>
import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { db, getSetting } from '../db.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const registry = new Map()

export function registerDriver(name, driver) {
  registry.set(name, driver)
}
export function listDrivers() {
  return [...registry.keys()]
}

export function getProviderConfig(provider) {
  const row = db.prepare('SELECT config_json FROM storage_providers WHERE provider = ?').get(provider)
  try {
    return row ? JSON.parse(row.config_json) : {}
  } catch {
    return {}
  }
}

export function getActiveProvider() {
  return getSetting('active_provider', 'local')
}

// Returns a driver instance bound to its stored config, or throws if missing.
export function getDriver(provider = getActiveProvider()) {
  const factory = registry.get(provider)
  if (!factory) throw new Error(`存储驱动未注册: ${provider}`)
  return typeof factory === 'function' ? factory(getProviderConfig(provider)) : factory
}

// Dynamically import every file in storage/ so each self-registers.
export async function loadDrivers() {
  const dir = join(__dirname, '..', 'storage')
  let entries = []
  try {
    entries = await readdir(dir)
  } catch {
    return
  }
  for (const f of entries) {
    if (f.endsWith('.js')) {
      try {
        await import(pathToFileURL(join(dir, f)).href)
      } catch (e) {
        console.error(`存储驱动加载失败 ${f}:`, e.message)
      }
    }
  }
}
