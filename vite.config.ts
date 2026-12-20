import { defineConfig } from 'vitest/config'

export default defineConfig({
  server: {
    host: true,
    port: 5188,
    strictPort: true,
    proxy: {
      '/ws': {
        target: 'http://127.0.0.1:9001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: true,
    port: 4188,
    strictPort: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
