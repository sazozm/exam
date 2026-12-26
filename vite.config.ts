import { defineConfig } from 'vite'

// Base is injected at build time. Locally it defaults to '/' (dev works at root);
// the GitHub Actions deploy workflow sets VITE_BASE to '/<repo>/' for project pages.
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  root: '.',
  server: {
    port: 5173,
    open: true
  },
  build: {
    outDir: 'dist',
    sourcemap: true
  }
})
