# MCloud — 个人云存储 · 工程规格 (SPEC)

> 我们自己的项目。参考(只读、不可改):SoloCloud
> (`/Volumes/HoseaExtension/CodeWork/PycharmProjects/SoloCloud`,Flask 实现)。
> UI 唯一依据:`MCloud/DESIGN.md`(暖调极简 · 常青绿 #2F6B57 · Fraunces 标题 · Geist 正文)。

## Context

MCloud 是一个**单用户、自托管**的个人云存储应用,用 Node.js 全栈重写。功能对标
SoloCloud 但实现是我们自己的、更好的版本。它解决的痛点:把零散的文件、笔记、随手记录
统一收进一个清爽安静的私人空间,支持多种云存储后端,能力来自单人日常使用而非团队协作。

- **Who:** 仅项目所有者一人(单用户,首次启动设置密码)。
- **现状:** MCloud 近乎空仓 + 已有 `frontend/`(Vite+React 文件页骨架,调 `/api/*`)+ `DESIGN.md`。后端尚未存在。
- **目标行为:** 完整可用的个人云盘:文件管理、笔记、随心记录、多云存储、会话登录。
- **Why now:** 从零起步,先锁定 API 契约,才能让前后端 / 多 agent 并行开发不打架。
- **完成判据:** 见每个 Epic 的验收标准;总判据 = 四大模块端到端可用,前端严格符合 DESIGN.md。

## 技术栈(已定)

| 层 | 选型 | 备注 |
|----|------|------|
| 后端 | **Fastify** (Node 25, ESM) | 路由/校验/插件 |
| DB | **SQLite** via `node:sqlite`(Node 25 内置) | 零原生依赖、无需编译;同步 API |
| 鉴权 | `@fastify/cookie` 签名 cookie 会话 + `bcryptjs` 哈希 | 单用户 |
| 上传 | `@fastify/multipart` | 文件流 |
| 缩略图 | **sharp**(图片)+ `ffmpeg`(视频首帧,best-effort,缺失则降级图标) | 原生依赖 sharp |
| 静态托管 | `@fastify/static` | 生产托管前端 `dist/` |
| 前端 | **React + Vite**(已建 `frontend/`) | 纯 CSS,token 来自 DESIGN.md |
| 云存储 | 本地 + S3 兼容 + 阿里 OSS + 腾讯 COS + WebDAV(坚果云) | 可插拔接口 |

**仓库结构(monorepo):**
```
MCloud/
  DESIGN.md            设计系统(唯一 UI 依据)
  docs/SPEC.md         本文件
  backend/             Fastify + node:sqlite
    src/server.js
    src/db.js
    src/lib/{auth,filetype,storage}.js
    src/storage/{local,s3,oss,cos,webdav}.js
    src/routes/{auth,files,notes,moments,storage,share}.js
    data/              sqlite db + 本地上传(gitignored)
  frontend/            Vite + React(已存在)
```

## 全局约定

- 所有 API 前缀 `/api`,返回 JSON,`Content-Type: application/json`。
- **鉴权:** 签名 cookie `mc_session`(httpOnly, sameSite=lax)。未登录访问受保护端点统一返回 **401** `{ "error": "unauthorized" }`(前端 `client.js` 已把 401/403 当作需登录)。
- **错误体:** `{ "error": "<人类可读消息>" }` + 恰当 HTTP 状态(400 入参错误 / 401 未登录 / 404 不存在 / 413 超限 / 500 服务端)。
- **分页:** `?page=1&per_page=24`;响应含 `{ items..., total, pages, current_page }`。
- **时间:** ISO 8601 UTC 字符串(如 `2026-06-16T12:00:00Z`)。
- **文件类型枚举:** `image | video | audio | archive | code | document | other`(由扩展名 + MIME 推断)。

---

## 数据模型 (SQLite DDL)

```sql
CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE files (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  filename          TEXT NOT NULL,          -- 存储用唯一名 (uuid.ext)
  original_filename TEXT NOT NULL,          -- 用户原始名
  file_type         TEXT NOT NULL,          -- 枚举
  mime_type         TEXT,
  file_size         INTEGER NOT NULL,       -- bytes
  file_path         TEXT NOT NULL,          -- 本地绝对路径 或 云对象 key
  thumbnail_path    TEXT,                   -- 本地缩略图路径 (nullable)
  storage_type      TEXT NOT NULL,          -- local|s3|oss|cos|webdav
  created_at        TEXT NOT NULL
);
CREATE INDEX idx_files_created ON files(created_at DESC);
CREATE INDEX idx_files_type    ON files(file_type);

CREATE TABLE notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL DEFAULT '',
  content    TEXT NOT NULL DEFAULT '',
  tags       TEXT NOT NULL DEFAULT '',      -- 逗号分隔
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE moments (                       -- 随心记录
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  content    TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE moment_attachments (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  moment_id INTEGER NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
  file_id   INTEGER NOT NULL REFERENCES files(id)   ON DELETE CASCADE
);

CREATE TABLE shares (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id      INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,
  expires_at   TEXT,                         -- null = 永久
  max_access   INTEGER NOT NULL DEFAULT 0,   -- 0 = 无限
  access_count INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);

CREATE TABLE storage_providers (
  provider    TEXT PRIMARY KEY,             -- local|s3|oss|cos|webdav
  config_json TEXT NOT NULL DEFAULT '{}',   -- 加密前先明文存(本地自托管);密钥不出库
  is_active   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);  -- 如 quota_bytes、active_provider 冗余等
```

---

## REST API 契约(核心交付物)

### Auth
| 方法 | 路径 | 入参 | 返回 | 说明 |
|------|------|------|------|------|
| GET | `/api/auth/status` | — | `{ needs_setup:bool, authenticated:bool, username?:str }` | 引导前端走设置 / 登录 / 进主界面 |
| POST | `/api/auth/setup` | `{username,password}` | `{username}` + 设 cookie | 仅当无用户时可用,否则 409 |
| POST | `/api/auth/login` | `{username,password}` | `{username}` + 设 cookie | 失败 401 |
| POST | `/api/auth/logout` | — | `{ok:true}` | 清 cookie |
| GET | `/api/auth/me` | — | `{username}` | 401 未登录 |

### Files
| 方法 | 路径 | 入参 | 返回 |
|------|------|------|------|
| GET | `/api/files` | `?page&per_page&type&search&sort_by(created_at\|filename\|file_size\|file_type)&sort_order(asc\|desc)` | `{ files:[File], total, pages, current_page }` |
| POST | `/api/upload` | multipart,字段 `file`(可多个) | `{ uploaded:[{file_id,original_filename,file_type,storage_type}] }` |
| POST | `/api/upload-from-url` | `{url}` | `{file_id, original_filename, file_type, storage_type}` |
| GET | `/api/files/:id` | — | 文件流(local 直传 / 云 302 重定向到签名 URL) |
| GET | `/api/files/:id/thumbnail` | — | 缩略图(image: sharp 生成;video: ffmpeg 首帧;否则 404 → 前端回退类型图标) |
| DELETE | `/api/files/:id` | — | `{ok:true}` 同时删本地文件/缩略图/云对象 |

`File` 对象:`{ id, filename, original_filename, file_type, mime_type, file_size, storage_type, has_thumbnail:bool, created_at }`(`file_path` 不外泄)。

### Share
| 方法 | 路径 | 入参 | 返回 |
|------|------|------|------|
| POST | `/api/files/:id/share` | `{expires_hours(默认168,0=永久), max_access(默认0=无限)}` | `{ token, url, expires_at }` |
| GET | `/api/files/:id/shares` | — | `{ shares:[{id,token,expires_at,max_access,access_count,created_at}] }` |
| DELETE | `/api/shares/:id` | — | `{ok:true}` |
| GET | `/api/shared/:token` | — | **公开(无需登录)** `{ original_filename, file_size, file_type, has_thumbnail }`;过期/超次 410 |
| GET | `/api/shared/:token/download` | — | **公开** 文件流;每次 `access_count++`,超 `max_access` 或过期则 410 |

前端另有公开页面路由 `/shared/:token`(React 渲染下载页)。

### Notes
| 方法 | 路径 | 入参 | 返回 |
|------|------|------|------|
| GET | `/api/notes` | `?page&per_page&search` | `{ notes:[{id,title,content,tags,created_at,updated_at}], total, pages, current_page }` |
| POST | `/api/notes` | `{title,content,tags}` | `{id, ...note}` |
| GET | `/api/notes/:id` | — | `{...note}` |
| PUT | `/api/notes/:id` | `{title?,content?,tags?}` | `{...note}` |
| DELETE | `/api/notes/:id` | — | `{ok:true}` |

### Moments(随心记录,类聊天时间流)
| 方法 | 路径 | 入参 | 返回 |
|------|------|------|------|
| GET | `/api/moments` | `?page&per_page`(按 created_at 倒序) | `{ moments:[Moment], total, pages, current_page }` |
| POST | `/api/moments` | `{content}` 或 multipart(`content` + `file` 多个) | `{...Moment}` |
| DELETE | `/api/moments/:id` | — | `{ok:true}`(级联删附件关联) |

`Moment` 对象:`{ id, content, created_at, attachments:[{file_id, original_filename, file_type, has_thumbnail}] }`。

### Storage(多云存储设置)
| 方法 | 路径 | 入参 | 返回 |
|------|------|------|------|
| GET | `/api/storage/config` | — | `{ active_provider, providers:[{provider, configured:bool}], usage:{used,total} }` |
| PUT | `/api/storage/active` | `{provider}` | `{active_provider}` |
| PUT | `/api/storage/providers/:provider` | `{config}`(各家字段不同) | `{provider, configured:true}` |
| POST | `/api/storage/test` | `{provider, config}` | `{ok:bool, message}` |

`usage`:`used` = files.file_size 之和,`total` = `settings.quota_bytes`(默认 100GB,可设)。前端侧栏用量条读它。

**可插拔存储接口(`src/lib/storage.js`):**
```js
interface StorageDriver {
  put(localTmpPath, key) -> { key }          // 落盘/上云
  getStream(key) -> ReadableStream           // 本地直读
  getUrl(key) -> string | null               // 云:签名 URL(本地返回 null)
  delete(key) -> void
  test(config) -> { ok, message }
}
```
驱动:`local`(磁盘)、`s3`(S3 兼容:endpoint/region/bucket/accessKey/secretKey)、`oss`(阿里)、`cos`(腾讯)、`webdav`(坚果云:url/user/pass)。

---

## Epics(可并行,依赖见图)

```
E0 后端骨架+DB+鉴权 ─┬─> E1 文件模块 ──> E2 分享
                     ├─> E3 笔记
                     ├─> E4 随心记录(依赖 E1 的文件上传)
                     └─> E5 多云存储(E1 用其接口,先出 local 驱动)
E6 前端接入(已起步)── 依赖各自 API 契约;契约已锁,可与后端并行
```

### E0 — 后端骨架 + DB + 鉴权
- Fastify 启动(端口 5000,与现有 vite 代理一致),`node:sqlite` 初始化 + 建表 + 迁移幂等。
- 签名 cookie 会话;`requireAuth` preHandler。
- `POST /api/auth/setup|login|logout`、`GET /api/auth/status|me`。
- **验收:** 首启 `status.needs_setup=true`;setup 后能登录拿到 cookie;受保护端点未登录返回 401。

### E1 — 文件模块
- 上传(multipart 多文件)、列表(分页/搜索/排序/类型筛选)、下载、删除。
- 缩略图:sharp 生成图片缩略图(长边 ~400px),视频用 ffmpeg 首帧(缺失降级)。
- file_type 推断工具。
- **验收:** 上传 → `/api/files` 出现;图片有缩略图;删除清磁盘+DB;搜索/排序/分页正确;空文件、超大文件(413)、无扩展名文件都有正确行为。

### E2 — 分享
- 生成 token、过期/次数限制、公开下载页接口、计数、撤销。
- **验收:** 生成链接可匿名下载;过期或超次返回 410;撤销后失效。

### E3 — 笔记
- CRUD + 标签 + 分页 + 搜索。
- **验收:** 增改删查均通过;`updated_at` 随更新变化。

### E4 — 随心记录
- 时间流列表(倒序分页)、发文字、发带附件(走 E1 上传)、删除。
- **验收:** 发纯文字/带附件都可;附件可预览/下载;删除级联。

### E5 — 多云存储
- 存储驱动接口 + 5 个驱动;设置/测试连接/切换激活;用量统计。
- **验收:** local 驱动默认可用;配置 S3 测试连接成功;切换后新上传落到该后端;`usage` 正确。

### E6 — 前端接入(React,严格遵 DESIGN.md)
- 已有:文件页骨架、登录门、客户端 `client.js`、主题切换。
- 待补:真实登录/首次设置表单、笔记页、随心记录页、分享页、存储设置页;接入各 API。
- **验收:** 四大模块界面均符合 DESIGN.md;`/qa` 跑通主要流程;`/design-review` 无明显瑕疵。

---

## 测试金字塔
| 层 | 内容 | 数量(起步) |
|----|------|------|
| 单元 | filetype 推断、storage 驱动 put/getUrl、share 过期判定、auth 哈希 | +10 |
| 集成 | setup→login→upload→list→download→delete;share→匿名下载→过期;moment 带附件 | +6 |
| E2E | 登录 → 各页主流程(`/qa` 浏览器驱动) | +4 |

## Out of Scope(本次明确不做)
- 多用户 / 注册 / 权限体系。
- 文件夹层级(SoloCloud 也是扁平,本次保持扁平 + 类型筛选 + 搜索)。
- 文件版本历史、回收站。
- 端到端加密。
- 移动端原生 App。

## Rollback
全新项目,无生产数据。回滚 = `git revert` 对应提交;SQLite 单文件,删 `backend/data/mcloud.db` 即重置。

## Files Reference(将创建)
| 文件 | 作用 |
|------|------|
| `backend/src/server.js` | Fastify 启动 + 插件 + 路由注册 + 生产静态托管 |
| `backend/src/db.js` | node:sqlite 初始化 + DDL + 迁移 |
| `backend/src/lib/auth.js` | 哈希/校验/会话/requireAuth |
| `backend/src/lib/filetype.js` | 类型推断 |
| `backend/src/lib/storage.js` | 驱动注册 + 接口 |
| `backend/src/storage/*.js` | local/s3/oss/cos/webdav 驱动 |
| `backend/src/routes/*.js` | auth/files/share/notes/moments/storage |
| `frontend/src/pages/*` | Files(有)/Notes/Moments/Shared/StorageSettings/Login |
