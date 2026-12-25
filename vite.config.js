import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  root: '.',
  publicDir: false,
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1'
  },
  worker: {
    format: 'es'
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
    sourcemap: false,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 8000,
    reportCompressedSize: false
  },
  optimizeDeps: {
    entries: ['index.html']
  }
});
