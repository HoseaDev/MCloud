// S3-compatible storage driver (AWS S3 / MinIO / Cloudflare R2).
// Self-registers on import. SDK imported lazily so a missing optional dep
// degrades gracefully (test() reports it; put/getUrl throw a clear error).
// config: { endpoint?, region, bucket, accessKeyId, secretAccessKey, forcePathStyle? }
import { createReadStream } from 'node:fs'
import { registerDriver } from '../lib/storage.js'

async function loadSdk() {
  // Returns the S3 client classes + presigner, or null if SDK not installed.
  try {
    const s3 = await import('@aws-sdk/client-s3')
    const presigner = await import('@aws-sdk/s3-request-presigner')
    return { s3, getSignedUrl: presigner.getSignedUrl }
  } catch {
    return null
  }
}

function makeClient(s3, config) {
  const { endpoint, region, accessKeyId, secretAccessKey, forcePathStyle } = config || {}
  return new s3.S3Client({
    region: region || 'us-east-1',
    endpoint: endpoint || undefined,
    forcePathStyle: forcePathStyle ?? !!endpoint,
    credentials: accessKeyId
      ? { accessKeyId, secretAccessKey }
      : undefined,
  })
}

function s3Factory(config) {
  const bucket = config?.bucket
  return {
    async put(localTmpPath, key) {
      const sdk = await loadSdk()
      if (!sdk) throw new Error('S3 SDK 未安装')
      const client = makeClient(sdk.s3, config)
      await client.send(
        new sdk.s3.PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(localTmpPath) })
      )
      return { key }
    },
    getStream() {
      return null // cloud: files route falls back to getUrl
    },
    async getUrl(key) {
      const sdk = await loadSdk()
      if (!sdk) throw new Error('S3 SDK 未安装')
      const client = makeClient(sdk.s3, config)
      return sdk.getSignedUrl(
        client,
        new sdk.s3.GetObjectCommand({ Bucket: bucket, Key: key }),
        { expiresIn: 3600 }
      )
    },
    async delete(key) {
      const sdk = await loadSdk()
      if (!sdk) throw new Error('S3 SDK 未安装')
      const client = makeClient(sdk.s3, config)
      await client.send(new sdk.s3.DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },
    async test(testConfig) {
      const cfg = testConfig || config
      const sdk = await loadSdk()
      if (!sdk) return { ok: false, message: 'SDK 未安装' }
      try {
        const client = makeClient(sdk.s3, cfg)
        await client.send(new sdk.s3.HeadBucketCommand({ Bucket: cfg?.bucket }))
        return { ok: true, message: 'S3 连接成功' }
      } catch (e) {
        return { ok: false, message: e?.message || 'S3 连接失败' }
      }
    },
  }
}

registerDriver('s3', s3Factory)
