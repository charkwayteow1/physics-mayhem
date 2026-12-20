import { defineConfig } from 'vite';

// base './' makes the build work from any folder on any host.
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 4000 },
});
