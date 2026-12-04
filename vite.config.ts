import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const DEFAULT_API_TARGET = 'http://111.170.33.3:7999'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_WALLET_API_URL || DEFAULT_API_TARGET

  return {
    plugins: [react(), tailwindcss()],
    server: {
      // 开发环境把 /wallet 反代到后端：后端不返回 CORS 头，直连会被浏览器拦截。
      proxy: {
        '/wallet': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
