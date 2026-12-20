import { defineConfig } from 'vite';

// base './' makes the build work from any folder on any host.
// Rapier (physics, with its wasm inlined) and three.js rarely change, so they ship as their own
// chunks: after a game update, returning players only re-download the small game chunk.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@dimforge')) return 'rapier';
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
});
