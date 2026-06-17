# MCloud

单用户、自托管的个人云存储。Node.js 全栈:**Fastify + node:sqlite**(后端)+ **React/Vite**(前端)。

- 设计系统:[`DESIGN.md`](./DESIGN.md)(暖调极简 · 常青绿 · Fraunces 标题)
- 工程规格 / API 契约:[`docs/SPEC.md`](./docs/SPEC.md)

## 开发

```bash
npm run install:all          # 装前后端依赖

# 两个终端分别跑:
npm run dev:backend          # Fastify on http://127.0.0.1:5001
npm run dev:frontend         # Vite  on http://localhost:5173 (代理 /api → 5001)
```

首次打开会引导设置管理员账号(单用户)。

> 端口用 **5001** 而非 5000:macOS 的 Control Center / AirPlay Receiver 占用 `*:5000`。
> 测试请用 `127.0.0.1`,不要用 `localhost`(可能解析到 IPv6 命中 AirPlay)。

## 生产

```bash
npm run build:frontend       # 产出 frontend/dist
npm start                    # Fastify 托管 dist + API
```

## 结构

```
backend/   Fastify + node:sqlite(路由自动加载、存储驱动自注册)
frontend/  Vite + React(纯 CSS,token 来自 DESIGN.md)
docs/SPEC.md  REST API 契约 + 数据模型(唯一事实来源)
```
