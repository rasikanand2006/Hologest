import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths, so the built app also works from a sub-folder (e.g. GitHub Pages)
  base: './',
  server: { port: 5173, open: false },
  build: { chunkSizeWarningLimit: 1200 },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
