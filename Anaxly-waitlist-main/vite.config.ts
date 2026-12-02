import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import seoPages from './vite/seo-pages'
import localDemoPlugin from './vite/local-demo'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src/classroom'),
    },
  },
  plugins: [react(), tailwindcss(), seoPages(), localDemoPlugin()],
  // Prevent Vite from walking up to parent e:\AI_tutor\postcss.config.mjs
  css: {
    postcss: {
      plugins: [],
    },
  },
})
