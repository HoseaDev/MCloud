// Aliyun OSS storage driver via `ali-oss`. Self-registers on import.
// SDK imported lazily so a missing optional dep degrades gracefully.
// config: { region, bucket, accessKeyId, accessKeySecret }
import { registerDriver } from '../lib/storage.js'

async function makeClient(config) {
  // Returns an ali-oss client, or null if SDK not installed.
  let OSS
  try {
    OSS = (await import('ali-oss')).default
  } catch {
    return null
  }
  const { region, bucket, accessKeyId, accessKeySecret } = config || {}
  return new OSS({ region, bucket, accessKeyId, accessKeySecret })
}

function ossFactory(config) {
  return {
    async put(localTmpPath, key) {
      const client = await makeClient(config)
      if (!client) throw new Error('OSS SDK 未安装')
      await client.put(key, localTmpPath)
      return { key }
    },
    getStream() {
      return null // cloud: files route falls back to getUrl
    },
    async getUrl(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('OSS SDK 未安装')
      return client.signatureUrl(key, { expires: 3600 })
    },
    async delete(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('OSS SDK 未安装')
      await client.delete(key)
    },
    async test(testConfig) {
      const cfg = testConfig || config
      try {
        const client = await makeClient(cfg)
        if (!client) return { ok: false, message: 'SDK 未安装' }
        await client.getBucketInfo(cfg?.bucket)
        return { ok: true, message: 'OSS 连接成功' }
      } catch (e) {
        return { ok: false, message: e?.message || 'OSS 连接失败' }
      }
    },
  }
}

registerDriver('oss', ossFactory)
