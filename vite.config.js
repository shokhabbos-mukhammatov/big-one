// Big One web UI (web/). API, clips and photos come from server.mjs on :5173 through this proxy.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = 'http://localhost:5173';
export default defineConfig({
  plugins: [react()],
  publicDir: 'public', // only llms.txt (plain-text summary for AI reviewers)
  server: { port: 5174, strictPort: true, proxy: { '/api': api, '/runs': api, '/presets': api, '/uploads': api, '/media': api } },
  build: { outDir: 'dist', emptyOutDir: true, rollupOptions: { input: { main: 'index.html', app: 'app.html' } } },
});
