import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://arkanis.site',
  base: '/blog',
  output: 'static',
  outDir: '../dist-blog',
  trailingSlash: 'never',
  build: {
    format: 'file',
  },
  vite: {
    // Express 4 hoists cookie@0.7 at repo root while Astro 7 expects cookie@2;
    // bundling cookie in the prerender environment keeps Astro's nested cookie@2 intact.
    environments: {
      prerender: {
        resolve: {
          noExternal: ['cookie'],
        },
      },
    },
  },
});
