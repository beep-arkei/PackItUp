import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    exclude: ['wasm-media-encoders'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
