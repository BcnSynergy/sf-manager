import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { LICENSE_OF, SHIPPED_PACKAGES } from './shipped-packages.mjs';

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

// The license notices of the third-party code in the site (TD-59).
const MODULES = new URL('./node_modules/', import.meta.url);
const LICENSES = new URL('./licenses/', import.meta.url);

async function licenseText(name) {
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE/LICENSE']) {
    const url = new URL(`${LICENSE_OF[name] ?? name}/${file}`, MODULES);
    // Pagefind's LICENSE is a folder.
    if (existsSync(url) && (await stat(url)).isFile()) {
      return (await readFile(url, 'utf8')).replace(/\r\n/g, '\n').trim();
    }
  }
  throw new Error(`No license file for ${name}`);
}

const version = async (name) =>
  JSON.parse(await readFile(new URL(`${name}/package.json`, MODULES), 'utf8')).version;

const thirdPartyNotices = {
  name: 'third-party-notices',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      // Packages with the same license text share one entry.
      const groups = new Map();
      for (const name of SHIPPED_PACKAGES) {
        const text = await licenseText(name);
        groups.set(text, [...(groups.get(text) ?? []), `${name} ${await version(name)}`]);
      }
      const bundled = await readFile(
        new URL(`pagefind-${await version('pagefind')}.txt`, LICENSES),
        'utf8',
      );
      const rule = `\n\n${'-'.repeat(72)}\n\n`;
      const header = [
        'Third-party code in this site, and its license notices.',
        'The fonts and their licenses are in fonts/*-OFL.txt.',
      ].join('\n');
      const entries = [...groups].map(([text, names]) => `${names.join('\n')}\n\n${text}`);
      await writeFile(
        new URL('THIRD-PARTY-NOTICES.txt', dir),
        `${header}${rule}${entries.join(rule)}${rule}${bundled}`,
      );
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
    thirdPartyNotices,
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
      sidebar: [
        { slug: 'index' },
        {
          label: 'Introducción',
          translations: { ca: 'Introducció', en: 'Introduction' },
          items: [
            { slug: 'introduction/overview' },
            { slug: 'introduction/roles' },
            { slug: 'introduction/access' },
          ],
        },
        {
          label: 'Configuración y administración',
          translations: { ca: 'Configuració i administració', en: 'Setup and administration' },
          items: [
            { slug: 'setup/organization' },
            { slug: 'setup/users' },
            { slug: 'setup/communities' },
            { slug: 'setup/elements' },
            { slug: 'setup/templates' },
          ],
        },
        {
          label: 'Trabajo diario',
          translations: { ca: 'Treball diari', en: 'Daily work' },
          items: [
            { slug: 'daily/schedule' },
            { slug: 'daily/review' },
            { slug: 'daily/signing' },
            { slug: 'daily/history' },
          ],
        },
        {
          label: 'Pruébalo',
          translations: { ca: 'Prova-ho', en: 'Try it' },
          items: [{ slug: 'demo/tour' }, { slug: 'demo/qr' }],
        },
      ],
    }),
  ],
});
