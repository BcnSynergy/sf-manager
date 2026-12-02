import { copyFile, mkdir, readdir } from 'node:fs/promises';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

const REPOSITORY = 'https://github.com/BcnSynergy/sf-manager';
const BASE = '/sf-manager';

const FONTS = new URL('../apps/web/src/assets/fonts/', import.meta.url);

// The fonts' licenses must be published with them.
const fontLicenses = {
  name: 'font-licenses',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const target = new URL('fonts/', dir);
      await mkdir(target, { recursive: true });
      const names = (await readdir(FONTS)).filter((name) => name.endsWith('-OFL.txt'));
      await Promise.all(names.map((name) => copyFile(new URL(name, FONTS), new URL(name, target))));
    },
  },
};

// The manual's public site (spec `user-manual`). GitHub Pages serves it under
// `/sf-manager/`, so every internal link needs that base: use relative links
// in the pages.
export default defineConfig({
  site: 'https://bcnsynergy.github.io',
  base: BASE,
  trailingSlash: 'always',
  redirects: { '/': `${BASE}/es/` },
  // The app's own marks, not copies of them.
  publicDir: '../apps/web/public',
  integrations: [
    fontLicenses,
    starlight({
      title: 'SF-Manager',
      logo: { src: '../apps/web/public/favicon.svg', alt: '' },
      favicon: '/favicon.svg',
      defaultLocale: 'es',
      locales: {
        es: { label: 'Español', lang: 'es' },
        ca: { label: 'Català', lang: 'ca' },
        en: { label: 'English', lang: 'en' },
      },
      social: [{ icon: 'github', label: 'GitHub', href: REPOSITORY }],
      customCss: ['./src/styles/manual.css'],
      sidebar: [{ slug: 'index' }],
    }),
  ],
});
