import { defineConfig } from 'astro/config';

export default defineConfig({
  // Canonical and sharing links need the real address: set SITE_URL where the site is built.
  site: process.env.SITE_URL,
  // On GitHub Pages the site lives in a folder: BASE_PATH is /forge-site there, and nothing here.
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'always',
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  markdown: { shikiConfig: { theme: 'vesper' } },
});
