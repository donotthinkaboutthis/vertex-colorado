import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500, copyPublicDir: true }, worker: { format: 'es' }, server: { host: '127.0.0.1' } });
