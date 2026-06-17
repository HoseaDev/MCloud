# syntax=docker/dockerfile:1
# MCloud — single image: builds the React frontend, then runs the Fastify
# backend which serves both /api and the static SPA. See docs/SPEC.md.

# 1) Build the React frontend → frontend/dist
FROM node:25-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# 2) Install backend production deps (keeps optionalDependencies:
#    sharp for image thumbnails + cloud SDKs for multi-cloud storage)
FROM node:25-slim AS backend-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev

# 3) Runtime
FROM node:25-slim AS runtime
ENV NODE_ENV=production
# ffmpeg enables video first-frame thumbnails (best-effort; remove to slim image)
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend-deps /app/backend/node_modules ./backend/node_modules
COPY backend/ ./backend/
COPY --from=frontend /app/frontend/dist ./frontend/dist

# server.js resolves ../../frontend/dist from backend/src, so the /app layout
# above matches. Data (SQLite + uploads + thumbnails) lives in the /data volume.
ENV PORT=5001 \
    HOST=0.0.0.0 \
    MC_DATA_DIR=/data
EXPOSE 5001
VOLUME ["/data"]

# Drop root for runtime (node image ships an unprivileged `node` user).
RUN mkdir -p /data && chown -R node:node /data
USER node

CMD ["node", "backend/src/server.js"]
