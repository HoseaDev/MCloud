// Thumbnail generation. Images via sharp (optional dep — lazy import, degrade to
// null if missing); video first frame via ffmpeg IF on PATH. Never throws:
// returns the written destPath on success, or null on any failure. See SPEC E1.
import { spawn } from 'node:child_process'

// Resize an image's longest edge to ~400px and write a jpeg thumbnail.
async function imageThumbnail(localPath, destPath) {
  let sharp
  try {
    sharp = (await import('sharp')).default
  } catch {
    return null // sharp unavailable — frontend falls back to a type icon
  }
  try {
    await sharp(localPath)
      .rotate() // honor EXIF orientation
      .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(destPath)
    return destPath
  } catch {
    return null
  }
}

// Grab the first frame of a video via ffmpeg, scaled to ~400px wide jpeg.
function videoThumbnail(localPath, destPath) {
  return new Promise((resolve) => {
    let proc
    try {
      proc = spawn(
        'ffmpeg',
        ['-y', '-i', localPath, '-frames:v', '1', '-vf', 'scale=400:-1', destPath],
        { stdio: 'ignore' }
      )
    } catch {
      return resolve(null) // ffmpeg not on PATH
    }
    proc.on('error', () => resolve(null)) // ENOENT etc.
    proc.on('close', (code) => resolve(code === 0 ? destPath : null))
  })
}

// Dispatch by file_type. Only image/video get thumbnails; everything else null.
export async function generateThumbnail(localPath, fileType, destPath) {
  try {
    if (fileType === 'image') return await imageThumbnail(localPath, destPath)
    if (fileType === 'video') return await videoThumbnail(localPath, destPath)
    return null
  } catch {
    return null
  }
}
