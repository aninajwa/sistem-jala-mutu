import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.PORT ?? 5173);
  const basePath = env.BASE_PATH ?? '/';
  // Alamat backend saat development. Request ke /api/* diteruskan ke sini.
  const localQa = env.VITE_P1_LOCAL_QA === 'true';
  if (localQa && command === 'build') throw new Error('P1 local QA hanya untuk development; matikan mode QA untuk build rilis.');
  const apiTarget = env.VITE_API_PROXY_TARGET ?? (localQa ? 'http://127.0.0.1:5001' : 'http://localhost:5000');
  if (localQa && apiTarget !== 'http://127.0.0.1:5001') throw new Error('P1 QA hanya boleh proxy ke backend lokal port 5001.');

  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: "${env.PORT}"`);
  }

  return {
    base: basePath,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, 'src') },
      dedupe: ['react', 'react-dom'],
    },
    root: path.resolve(import.meta.dirname),
    build: {
      outDir: path.resolve(import.meta.dirname, 'dist'),
      emptyOutDir: true,
    },
    server: {
      port,
      strictPort: true,
      host: localQa ? '127.0.0.1' : '0.0.0.0',
      allowedHosts: localQa ? ['127.0.0.1', 'localhost'] : true,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
      },
    },
    preview: { port, host: '0.0.0.0', allowedHosts: true },
  };
});
