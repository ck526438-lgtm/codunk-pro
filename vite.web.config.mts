import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)))

/**
 * Configuration de l'application web (CODUNK PRO Web), publiée sur GitHub Pages
 * sous https://<compte>.github.io/codunk-pro/app/.
 */
export default defineConfig({
  root: resolve(root, 'web/app'),
  base: '/codunk-pro/app/',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': resolve(root, 'src/shared'),
      '@renderer': resolve(root, 'src/renderer/src'),
      '@main': resolve(root, 'src/main'),
      '@web': resolve(root, 'src/web'),
    },
  },
  build: {
    outDir: resolve(root, 'dist-web/app'),
    emptyOutDir: true,
    target: 'es2022',
  },
})
