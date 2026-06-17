// Map a filename to MCloud's file_type enum. See docs/SPEC.md.
const MAP = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'heic', 'avif', 'tiff'],
  video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv', 'wmv', 'm4v'],
  audio: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'],
  code: ['js', 'ts', 'jsx', 'tsx', 'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'rb', 'php', 'sh', 'json', 'yaml', 'yml', 'html', 'css', 'md'],
  document: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'csv'],
}

export function extOf(name) {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

export function fileTypeOf(name) {
  const ext = extOf(name)
  if (!ext) return 'other'
  for (const [type, exts] of Object.entries(MAP)) {
    if (exts.includes(ext)) return type
  }
  return 'other'
}

export function subfolderFor(type) {
  return (
    { image: 'images', video: 'videos', audio: 'audio', archive: 'archives', code: 'code' }[type] ||
    'files'
  )
}
