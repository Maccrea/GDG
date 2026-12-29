import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/ai-api': {
        target: 'https://jagarak.vercel.app',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ai-api/, ''),
      },
    },
  },
})