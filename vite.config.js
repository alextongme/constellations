import { defineConfig } from 'vite';
import { absoluteOgImagePlugin } from './vite-plugins/absolute-og-image.js';

// NASA's newest photograph of the Sun, fetched through the site's own
// address: NASA's server does not let other sites read its pictures. On
// Vercel, vercel.json does the same (src/scripts/sun-photo.js).
const sun = {
  '/constellations/sun/': {
    target: 'https://sdo.gsfc.nasa.gov',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/constellations\/sun\/hmi-(2048|4096)\.jpg$/, '/assets/img/latest/latest_$1_HMIIF.jpg'),
  },
};

export default defineConfig({
  base: '/constellations/',
  plugins: [absoluteOgImagePlugin('https://alextong.me')],
  server: { proxy: sun },
  preview: { proxy: sun },
  build: {
    outDir: 'dist',
  },
});
