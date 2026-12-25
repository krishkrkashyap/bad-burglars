import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  test: { root: '.', include: ['test/**/*.test.ts'] },
})
