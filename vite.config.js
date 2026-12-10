import { defineConfig } from 'vite';
import { absoluteOgImagePlugin } from './vite-plugins/absolute-og-image.js';

export default defineConfig({
  base: '/constellations/',
  plugins: [absoluteOgImagePlugin('https://alextongme.github.io')],
  build: {
    outDir: 'dist',
  },
});
