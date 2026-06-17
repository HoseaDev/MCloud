// SQLite via Node's built-in node:sqlite (Node 22.5+, stable in 24/25).
// Zero native deps, synchronous API (like better-sqlite3).
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = process.env.MC_DATA_DIR || join(__dirname, '..', 'data')
export const UPLOAD_DIR = join(DATA_DIR, 'uploads')
export const THUMB_DIR = join(DATA_DIR, 'thumbnails')

mkdirSync(DATA_DIR, { recursive: true })
mkdirSync(UPLOAD_DIR, { recursive: true })
mkdirSync(THUMB_DIR, { recursive: true })

const DB_PATH = process.env.MC_DB_PATH || join(DATA_DIR, 'mcloud.db')

export const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

// Full schema — see docs/SPEC.md. Idempotent; safe to run every boot.
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  filename          TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  file_type         TEXT NOT NULL,
  mime_type         TEXT,
  file_size         INTEGER NOT NULL,
  file_path         TEXT NOT NULL,
  thumbnail_path    TEXT,
  storage_type      TEXT NOT NULL,
  created_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_created ON files(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_files_type    ON files(file_type);

CREATE TABLE IF NOT EXISTS notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL DEFAULT '',
  content    TEXT NOT NULL DEFAULT '',
  tags       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS moments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  content    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS moment_attachments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  moment_id INTEGER NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
  file_id   INTEGER NOT NULL REFERENCES files(id)   ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shares (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id      INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,
  expires_at   TEXT,
  max_access   INTEGER NOT NULL DEFAULT 0,
  access_count INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS storage_providers (
  provider    TEXT PRIMARY KEY,
  config_json TEXT NOT NULL DEFAULT '{}',
  is_active   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`)

// Seed defaults: local is the default active provider; 100GB quota.
const seedProvider = db.prepare(
  `INSERT OR IGNORE INTO storage_providers (provider, config_json, is_active) VALUES (?, '{}', ?)`
)
seedProvider.run('local', 1)
db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('active_provider', 'local')`).run()
db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('quota_bytes', ?)`).run(
  String(100 * 1024 * 1024 * 1024)
)

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : fallback
}
export function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, String(value))
}
