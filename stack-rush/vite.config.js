import { defineConfig } from 'vite';

// './' makes the build work from any folder. three.js and the physics engine ship as their own
// files, so an update to the game doesn't re-download them.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: { output: { manualChunks(id) {
      if (id.includes('@dimforge')) return 'physics';
      if (id.includes('node_modules/three')) return 'three';
    } } },
  },
});
