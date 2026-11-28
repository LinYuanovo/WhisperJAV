import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: './',
  build: mode === 'desktop' ? { outDir: 'dist-desktop', rolldownOptions: { input: 'desktop.html' } } : undefined,
}));
