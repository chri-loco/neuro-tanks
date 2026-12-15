import { defineConfig } from 'vite';

// Relative base: the same build works on GitHub Pages (/neuro-tanks/) and on `vite preview`.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2024',
  },
});
