import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: __dirname,
  publicDir: 'public',
  esbuild: { jsx: 'transform', jsxFactory: 'React.createElement' },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/human': 'http://127.0.0.1:8000',
      '/onnxruntime': 'http://127.0.0.1:8000',
      '/mediapipe': 'http://127.0.0.1:8000',
      '/models': 'http://127.0.0.1:8000',
      '/face-engine.js': 'http://127.0.0.1:8000'
    }
  },
  build: {
    outDir: resolve(__dirname, '../frontend'),
    emptyOutDir: false,
    rollupOptions: { input: resolve(__dirname, 'index.html'), output: { entryFileNames: 'hazereno.js', assetFileNames: 'hazereno-[name][extname]' } }
  }
});
