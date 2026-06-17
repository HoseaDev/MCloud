// WebDAV storage driver (坚果云 / generic WebDAV) via `webdav`.
// Self-registers on import. SDK imported lazily so a missing optional dep
// degrades gracefully. getUrl returns null → files route streams via getStream.
// config: { url, username, password }
import { createReadStream } from 'node:fs'
import { dirname } from 'node:path/posix'
import { registerDriver } from '../lib/storage.js'

async function makeClient(config) {
  // Returns a webdav client, or null if SDK not installed.
  let webdav
  try {
    webdav = await import('webdav')
  } catch {
    return null
  }
  const { url, username, password } = config || {}
  return webdav.createClient(url, { username, password })
}

function webdavFactory(config) {
  return {
    async put(localTmpPath, key) {
      const client = await makeClient(config)
      if (!client) throw new Error('WebDAV SDK 未安装')
      const dir = dirname(key)
      if (dir && dir !== '.' && dir !== '/') {
        await client.createDirectory(dir, { recursive: true }).catch(() => {})
      }
      await new Promise((resolve, reject) => {
        const read = createReadStream(localTmpPath)
        const write = client.createWriteStream(key)
        read.on('error', reject)
        write.on('error', reject)
        write.on('finish', resolve)
        write.on('close', resolve)
        read.pipe(write)
      })
      return { key }
    },
    async getStream(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('WebDAV SDK 未安装')
      return client.createReadStream(key)
    },
    async getUrl() {
      return null // WebDAV has no signed URL; files route streams via getStream
    },
    async delete(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('WebDAV SDK 未安装')
      await client.deleteFile(key).catch(() => {})
    },
    async test(testConfig) {
      const cfg = testConfig || config
      try {
        const client = await makeClient(cfg)
        if (!client) return { ok: false, message: 'SDK 未安装' }
        await client.getDirectoryContents('/')
        return { ok: true, message: 'WebDAV 连接成功' }
      } catch (e) {
        return { ok: false, message: e?.message || 'WebDAV 连接失败' }
      }
    },
  }
}

registerDriver('webdav', webdavFactory)
