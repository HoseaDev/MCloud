// Tencent COS storage driver via `cos-nodejs-sdk-v5`. Self-registers on import.
// SDK imported lazily so a missing optional dep degrades gracefully.
// config: { secretId, secretKey, bucket, region }
import { registerDriver } from '../lib/storage.js'

async function makeClient(config) {
  // Returns a COS client, or null if SDK not installed.
  let COS
  try {
    COS = (await import('cos-nodejs-sdk-v5')).default
  } catch {
    return null
  }
  const { secretId, secretKey } = config || {}
  return new COS({ SecretId: secretId, SecretKey: secretKey })
}

function cosFactory(config) {
  const region = config?.region
  const bucket = config?.bucket
  return {
    async put(localTmpPath, key) {
      const { createReadStream, statSync } = await import('node:fs')
      const client = await makeClient(config)
      if (!client) throw new Error('COS SDK 未安装')
      await client.putObject({
        Bucket: bucket,
        Region: region,
        Key: key,
        Body: createReadStream(localTmpPath),
        ContentLength: statSync(localTmpPath).size,
      })
      return { key }
    },
    getStream() {
      return null // cloud: files route falls back to getUrl
    },
    async getUrl(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('COS SDK 未安装')
      return new Promise((resolve, reject) => {
        client.getObjectUrl(
          { Bucket: bucket, Region: region, Key: key, Sign: true, Expires: 3600 },
          (err, data) => (err ? reject(err) : resolve(data.Url))
        )
      })
    },
    async delete(key) {
      const client = await makeClient(config)
      if (!client) throw new Error('COS SDK 未安装')
      await client.deleteObject({ Bucket: bucket, Region: region, Key: key })
    },
    async test(testConfig) {
      const cfg = testConfig || config
      try {
        const client = await makeClient(cfg)
        if (!client) return { ok: false, message: 'SDK 未安装' }
        await new Promise((resolve, reject) => {
          client.headBucket(
            { Bucket: cfg?.bucket, Region: cfg?.region },
            (err, data) => (err ? reject(err) : resolve(data))
          )
        })
        return { ok: true, message: 'COS 连接成功' }
      } catch (e) {
        return { ok: false, message: e?.message || 'COS 连接失败' }
      }
    },
  }
}

registerDriver('cos', cosFactory)
