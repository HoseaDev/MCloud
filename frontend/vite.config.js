import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// MCloud Fastify backend dev server. Override with VITE_API_TARGET.
// Port 5001 (not 5000: macOS Control Center / AirPlay squats *:5000).
const API_TARGET = process.env.VITE_API_TARGET || 'http://127.0.0.1:5001'

// Paths that must hit the Flask backend during dev. Session-cookie auth
// works because Vite proxies same-origin and forwards the cookie.
const backendPaths = ['/api', '/shared', '/login', '/logout', '/storage-settings']

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      backendPaths.map((p) => [
        p,
        { target: API_TARGET, changeOrigin: true },
      ])
    ),
  },
  // Build into Flask's static dir so production can serve the SPA directly.
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
