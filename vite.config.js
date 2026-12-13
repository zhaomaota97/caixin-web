import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 生产构建时 JS/CSS/字体走 CDN（index.html 仍由源站提供）：
// CDN_BASE 可由环境变量覆盖；本地 dev 永远走同源。
const CDN_BASE = process.env.CDN_BASE || 'https://static-caixin.focus.beer'

export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? `${CDN_BASE.replace(/\/+$/, '')}/` : '/',
  plugins: [react()],
  server: {
    port: 5180,
    host: true,
  },
}))