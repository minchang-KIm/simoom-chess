import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { port: 5173, proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } }, worker: { format: 'es' } });
