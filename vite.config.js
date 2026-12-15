import { defineConfig } from 'vite';

// base './' permite abrir el build desde cualquier ruta (itch.io, subcarpetas, etc.)
export default defineConfig({
  base: './',
  server: { port: 5173, open: false },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
