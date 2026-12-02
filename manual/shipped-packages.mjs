// The npm packages whose code the build copies into the site, for the
// third-party notices (TD-59). Both the build and its checks read this list.
export const SHIPPED_PACKAGES = [
  'astro',
  '@astrojs/starlight',
  'astro-expressive-code',
  '@expressive-code/core',
  '@expressive-code/plugin-frames',
  '@expressive-code/plugin-shiki',
  '@expressive-code/plugin-text-markers',
  'pagefind',
  '@pagefind/default-ui',
];

// @pagefind/default-ui has no license file of its own; it is part of Pagefind
// and shares its MIT license.
export const LICENSE_OF = { '@pagefind/default-ui': 'pagefind' };
