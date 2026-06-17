// Local disk storage driver. Default provider. Self-registers on import.
import { createReadStream } from 'node:fs'
import { mkdir, rename, copyFile, unlink } from 'node:fs/promises'
import { dirname, join, isAbsolute } from 'node:path'
import { UPLOAD_DIR } from '../db.js'
import { registerDriver } from '../lib/storage.js'

function resolve(key) {
  // key is a relative path like "images/uuid.jpg"; store under UPLOAD_DIR.
  return isAbsolute(key) ? key : join(UPLOAD_DIR, key)
}

const localDriver = {
  async put(localTmpPath, key) {
    const dest = resolve(key)
    await mkdir(dirname(dest), { recursive: true })
    try {
      await rename(localTmpPath, dest)
    } catch {
      // cross-device fallback
      await copyFile(localTmpPath, dest)
      await unlink(localTmpPath).catch(() => {})
    }
    return { key }
  },
  getStream(key) {
    return createReadStream(resolve(key))
  },
  async getUrl() {
    return null // local serves via /api/files/:id stream
  },
  async delete(key) {
    await unlink(resolve(key)).catch(() => {})
  },
  async test() {
    return { ok: true, message: '本地存储可用' }
  },
}

// local takes no per-instance config, so register the singleton directly.
registerDriver('local', () => localDriver)
