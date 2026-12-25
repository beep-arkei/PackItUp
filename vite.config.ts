import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: process.env.ELECTRON_BUILD === '1' ? './' : '/',
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    exclude: ['wasm-media-encoders'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
