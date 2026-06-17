import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  plugins: [react(), tailwindcss()],
  build: { outDir: join(here, 'dist'), emptyOutDir: true },
  server: {
    port: 5176,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4144', changeOrigin: false },
    },
  },
});
