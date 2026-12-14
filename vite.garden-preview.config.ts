import { defineConfig } from 'vite';

// Standalone build of the garden corner preview (no PWA, not part of the app build).
export default defineConfig({
  optimizeDeps: { entries: ['garden-preview.html'] },
  build: {
    outDir: 'dist-garden-preview',
    emptyOutDir: true,
    rollupOptions: { input: 'garden-preview.html' },
  },
});
