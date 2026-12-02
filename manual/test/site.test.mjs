// Checks the built manual (spec `user-manual`): run `npm run build` first.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { MANUAL_SHOTS, VIEWPORTS } from '../scripts/shots.mjs';
import { LICENSE_OF, SHIPPED_PACKAGES } from '../shipped-packages.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const docs = join(root, 'src', 'content', 'docs');
const ORIGIN = 'https://bcnsynergy.github.io';
const BASE = '/sf-manager/';
const LOCALES = ['es', 'ca', 'en'];

function filesIn(directory) {
  return readdirSync(directory, { recursive: true })
    .map((name) => join(directory, name))
    .filter((path) => statSync(path).isFile());
}

// Only pages: not images kept beside them, nor partials (`_name.mdx`).
const slugsOf = (locale) =>
  filesIn(join(docs, locale))
    .map((path) => relative(join(docs, locale), path).split(sep).join('/'))
    .filter((path) => /(?:^|\/)[^_/][^/]*\.mdx?$/.test(path))
    .map((path) => path.replace(/\.mdx?$/, ''))
    .sort();

const pages = () => filesIn(dist).filter((path) => path.endsWith('.html'));
const read = (...path) => readFileSync(join(dist, ...path), 'utf8');

// The value of each `name="..."` attribute in some HTML.
const attributes = (html, name) =>
  [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);

// HTML shown as a code example loads nothing and links nowhere. Its copy
// button repeats it in `data-code`.
const withoutCode = (html) =>
  html.replace(/<(pre|code)\b[\s\S]*?<\/\1>/g, '').replace(/\sdata-code="[^"]*"/g, '');

// Every link and resource check reads addresses with `attributes`, so they
// would all pass if it found nothing.
test('the checks can read the addresses of a page', () => {
  const html = '<a class="x" href="/a/">a</a>\n<img src="/b.png" srcset="/c.png 2x" alt="">';
  assert.deepEqual(attributes(html, 'href'), ['/a/']);
  assert.deepEqual(attributes(html, 'src'), ['/b.png']);
  assert.deepEqual(attributes(html, 'srcset'), ['/c.png 2x']);
  for (const locale of LOCALES) {
    const page = read(locale, 'index.html');
    assert.ok(attributes(page, 'href').includes(`${BASE}favicon.svg`), locale);
    assert.ok(
      attributes(page, 'src').some((src) => src.startsWith(`${BASE}_astro/`)),
      locale,
    );
  }
});

test('every page belongs to a language, except the redirect and the 404 page', () => {
  const outside = pages()
    .map((path) => relative(dist, path).split(sep).join('/'))
    .filter((path) => !LOCALES.some((locale) => path.startsWith(`${locale}/`)));
  assert.deepEqual(outside.sort(), ['404.html', 'index.html']);
});

test('the three languages have the same pages', () => {
  const expected = slugsOf('es');
  assert.ok(expected.includes('index'));
  for (const locale of LOCALES) {
    assert.deepEqual(slugsOf(locale), expected, locale);
    for (const slug of expected) {
      const path = slug.replace(/(^|\/)index$/, '');
      assert.ok(existsSync(join(dist, locale, path, 'index.html')), `${locale}/${slug}`);
    }
  }
});

test('each language has its own page language and interface text', () => {
  for (const [locale, skipLink] of [
    ['es', 'Ir al contenido'],
    ['ca', 'Saltar al contingut'],
    ['en', 'Skip to content'],
  ]) {
    const html = read(locale, 'index.html');
    assert.match(html, new RegExp(`<html[^>]*\\slang="${locale}"`));
    assert.ok(html.includes(skipLink), `${locale}: "${skipLink}"`);
  }
});

test('every page names its versions in the three languages', () => {
  for (const locale of LOCALES) {
    for (const slug of slugsOf(locale)) {
      const path = slug.replace(/(^|\/)index$/, '');
      const address = (language) => `${ORIGIN}${BASE}${language}/${path ? `${path}/` : ''}`;
      const html = read(locale, path, 'index.html');
      const name = `${locale}/${slug}`;
      assert.ok(html.includes(`<link rel="canonical" href="${address(locale)}"`), name);
      for (const other of LOCALES) {
        const link = `<link rel="alternate" hreflang="${other}" href="${address(other)}"`;
        assert.ok(html.includes(link), `${name}: ${other}`);
      }
    }
  }
});

// Starlight's own Catalan text for these links is in English, so
// src/content/i18n/ca.json replaces it. Screen readers announce it.
test('heading links are labelled in the page language', () => {
  for (const [locale, label] of [
    ['es', 'Sección titulada «'],
    ['ca', 'Secció titulada «'],
    ['en', 'Section titled “'],
  ]) {
    const labels = [
      ...read(locale, 'index.html').matchAll(
        /class="sl-anchor-link"[\s\S]*?class="sr-only"[^>]*>([^<]*)</g,
      ),
    ].map((match) => match[1]);
    assert.ok(labels.length > 0, `${locale}: no heading links found`);
    for (const text of labels) assert.ok(text.startsWith(label), `${locale}: ${text}`);
  }
});

test('search has an index with every page of each language', () => {
  const { languages } = JSON.parse(read('pagefind', 'pagefind-entry.json'));
  assert.deepEqual(Object.keys(languages).sort(), [...LOCALES].sort());
  for (const locale of LOCALES) {
    const { hash, wasm, page_count: pageCount } = languages[locale];
    const count = slugsOf(locale).length;
    assert.equal(pageCount, count, locale);
    // Scripts load these files, so the link check does not see them.
    const files = ['pagefind.js', `pagefind.${hash}.pf_meta`, `wasm.${wasm}.pagefind`];
    for (const name of files) assert.ok(existsSync(join(dist, 'pagefind', name)), name);
    for (const folder of ['index', 'fragment']) {
      const parts = readdirSync(join(dist, 'pagefind', folder));
      const own = parts.filter((name) => name.startsWith(`${locale}_`));
      assert.ok(own.length >= (folder === 'fragment' ? count : 1), `${locale} ${folder}`);
    }
  }
});

test('the address without a language leads to Spanish', () => {
  assert.match(read('index.html'), /url=\/sf-manager\/es\/?"/);
});

test('every internal link, image, script, style and font exists under the base path', () => {
  const broken = [];
  for (const sheet of filesIn(dist).filter((path) => path.endsWith('.css'))) {
    const sheetUrl = new URL(BASE + relative(dist, sheet).split(sep).join('/'), ORIGIN);
    const urls = readFileSync(sheet, 'utf8').matchAll(/url\(\s*["']?([^"')]+)/g);
    for (const [, target] of urls) {
      const url = new URL(target, sheetUrl);
      if (url.origin !== ORIGIN) continue;
      const found =
        url.pathname.startsWith(BASE) && existsSync(join(dist, url.pathname.slice(BASE.length)));
      if (!found) broken.push(`${relative(dist, sheet)} -> ${target}`);
    }
  }
  for (const page of pages()) {
    let html = withoutCode(readFileSync(page, 'utf8'));
    // Starlight's 404 page names per-language addresses of itself that do not
    // exist, in search engine metadata only.
    if (relative(dist, page) === '404.html') {
      html = html.replace(/<link rel="(?:canonical|alternate)"[^>]*>/g, '');
    }
    const pageUrl = new URL(BASE + relative(dist, page).split(sep).join('/'), ORIGIN);
    const targets = [
      ...attributes(html, 'href'),
      ...attributes(html, 'src'),
      ...attributes(html, 'srcset').flatMap((set) =>
        set.split(',').map((part) => part.trim().split(/\s+/)[0]),
      ),
    ];
    for (const target of targets) {
      const url = new URL(target, pageUrl);
      if (url.origin !== ORIGIN) continue;
      const path = decodeURIComponent(url.pathname);
      const file = join(dist, path.slice(BASE.length));
      // A folder without its final slash is a page too.
      const isFolder = path.endsWith('/') || (existsSync(file) && statSync(file).isDirectory());
      const targetFile = isFolder ? join(file, 'index.html') : file;
      let found = path.startsWith(BASE) && existsSync(targetFile);
      // A link to a section needs that section in the target page. Text
      // fragments (`#:~:text=`) name no section.
      const toSection = url.hash.length > 1 && !url.hash.startsWith('#:~:');
      if (found && toSection && targetFile.endsWith('.html')) {
        const ids = attributes(readFileSync(targetFile, 'utf8'), 'id');
        found = ids.includes(decodeURIComponent(url.hash.slice(1)));
      }
      if (!found) broken.push(`${relative(dist, page)} -> ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('scripts, styles, fonts and images load only from the manual', () => {
  const external = [];
  const isExternal = (target) => /^(?:https?:)?\/\//.test(target);
  // `url(...)` values and `@import "..."` strings.
  const loadsExternal = (css) =>
    /(?:url\(\s*["']?|@import\s*["'])(?:https?:)?\/\//.test(
      css.replaceAll('&quot;', '"').replaceAll('&#39;', "'"),
    );
  for (const page of pages()) {
    const name = relative(dist, page);
    const html = withoutCode(readFileSync(page, 'utf8'));
    const loaded = [...html.matchAll(/<(?:script|img|source|link)\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !/rel="(?:canonical|alternate|sitemap)"/.test(tag));
    for (const tag of loaded) {
      const targets = [
        ...attributes(tag, 'src'),
        ...attributes(tag, 'href'),
        ...attributes(tag, 'srcset').flatMap((set) => set.split(',').map((part) => part.trim())),
      ];
      external.push(...targets.filter(isExternal).map((target) => `${name}: ${target}`));
    }
    const inline = [
      ...[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]),
      ...attributes(html, 'style'),
    ];
    external.push(...inline.filter(loadsExternal).map((css) => `${name}: ${css}`));
  }
  for (const file of filesIn(dist).filter((path) => path.endsWith('.css'))) {
    if (loadsExternal(readFileSync(file, 'utf8'))) external.push(relative(dist, file));
  }
  assert.deepEqual(external, []);
});

test('each typeface loads from its own files', () => {
  const css = filesIn(join(dist, '_astro'))
    .filter((path) => path.endsWith('.css'))
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n');
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, face]) => face);
  for (const [family, file] of [
    ['Montserrat', 'montserrat-latin'],
    ['Public Sans', 'public-sans-latin'],
    ['IBM Plex Mono', 'ibm-plex-mono-latin'],
  ]) {
    const own = faces.filter((face) =>
      new RegExp(`font-family:\\s*["']?${family}["']?\\s*(?:;|$)`).test(face),
    );
    // Latin and Latin Extended.
    assert.equal(own.length, 2, family);
    for (const face of own) assert.ok(face.includes(`/${file}-`), `${family}: ${face}`);
  }
  assert.match(manualCss(), /--sl-font: 'Public Sans';/);
  assert.match(manualCss(), /--sl-font-mono: 'IBM Plex Mono';/);
  assert.match(manualCss(), /font-family: 'Montserrat'/);
});

test('the license of each font family is published with the fonts', () => {
  const source = join(root, '..', 'apps', 'web', 'src', 'assets', 'fonts');
  const licenses = readdirSync(source).filter((name) => name.endsWith('-OFL.txt'));
  assert.equal(licenses.length, 3);
  for (const name of licenses) {
    assert.equal(read('fonts', name), readFileSync(join(source, name), 'utf8'), name);
  }
});

const installed = (name) =>
  JSON.parse(readFileSync(join(root, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'))
    .version;

// The license text a package ships, read here on its own, not through the
// build's code.
function packageLicense(name) {
  const folder = join(root, 'node_modules', ...(LICENSE_OF[name] ?? name).split('/'));
  const file = ['LICENSE', 'LICENSE.md', join('LICENSE', 'LICENSE')]
    .map((candidate) => join(folder, candidate))
    .find((path) => existsSync(path) && statSync(path).isFile());
  assert.ok(file, `${name}: no license file`);
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
}

test('the notices of the code inside Pagefind exist for the installed Pagefind', () => {
  const file = join(root, 'licenses', `pagefind-${installed('pagefind')}.txt`);
  assert.ok(
    existsSync(file),
    `Pagefind ${installed('pagefind')}: write ${relative(root, file)} (see TD-59 in docs/technical-debt.md)`,
  );
});

test('the third-party notices are published with the site', () => {
  const notices = read('THIRD-PARTY-NOTICES.txt');
  for (const name of SHIPPED_PACKAGES) {
    assert.ok(notices.includes(`${name} ${installed(name)}\n`), `${name} ${installed(name)}`);
    assert.ok(notices.includes(packageLicense(name)), `${name}: license text`);
  }
  // The code inside Pagefind's files is listed for one Pagefind version.
  const bundled = readFileSync(
    join(root, 'licenses', `pagefind-${installed('pagefind')}.txt`),
    'utf8',
  );
  assert.ok(notices.includes(bundled), 'licenses/pagefind-<version>.txt');
  for (const name of ['Svelte', 'mark.js', 'pagefind_stem', 'Snowball', 'minicbor', 'Blue Oak']) {
    assert.ok(bundled.includes(name), name);
  }
  assert.match(notices, /fonts\/\*-OFL\.txt/);
});

test('every image has an alt attribute', () => {
  const missing = pages().flatMap((page) =>
    [...withoutCode(readFileSync(page, 'utf8')).matchAll(/<img\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !/\salt(?:=|\s|>|\/)/.test(tag))
      .map((tag) => `${relative(dist, page)}: ${tag}`),
  );
  assert.deepEqual(missing, []);
});

// src/styles/manual.css repeats the app's color tokens (`--sf-ground` and so
// on), because the app's only stylesheet cannot be loaded here.
const manualCss = () => readFileSync(join(root, 'src', 'styles', 'manual.css'), 'utf8');

// The custom properties whose name starts with `prefix`, whatever their value.
// The first value of each name wins.
const tokens = (css, prefix) =>
  new Map(
    [...css.matchAll(new RegExp(`^\\s*--${prefix}([a-z-]+):\\s*([^;]+);`, 'gm'))]
      .map((match) => [match[1], match[2].trim()])
      .reverse(),
  );

// Each theme's part of the stylesheet. As in Starlight, the dark values come
// first.
function manualThemes() {
  const css = manualCss();
  const lightAt = css.indexOf(":root[data-theme='light']");
  assert.ok(lightAt > 0);
  return { light: css.slice(lightAt), dark: css.slice(0, lightAt) };
}

// Printed, the page keeps Starlight's own colors, which are always light. The
// manual's rules come later in the page, so outside `@media screen` they
// would win, and a visitor in dark mode would print pale text on white paper.
test('the colors apply only on screen', () => {
  const css = manualCss();
  const start = css.indexOf('@media screen {');
  assert.ok(start > 0);
  let end = css.indexOf('{', start) + 1;
  for (let depth = 1; depth > 0; end += 1) {
    assert.ok(end < css.length, 'unclosed @media screen');
    if (css[end] === '{') depth += 1;
    if (css[end] === '}') depth -= 1;
  }
  const printed = css.slice(0, start) + css.slice(end);
  assert.doesNotMatch(printed, /--(?:sf|sl-color)-/);
  assert.match(css.slice(start, end), /--sl-color-text:/);
  // Otherwise the browser fills the margins with its dark page color.
  assert.match(printed, /@media print \{\s*:root \{\s*color-scheme: light;/);
});

test('the colors match the app', () => {
  const app = readFileSync(join(root, '..', 'apps', 'web', 'src', 'index.css'), 'utf8');
  const darkAt = app.indexOf('@media (prefers-color-scheme: dark)');
  assert.ok(darkAt > 0);
  const appThemes = { light: app.slice(0, darkAt), dark: app.slice(darkAt) };
  const used = [...new Set([...manualCss().matchAll(/var\(--sf-([a-z-]+)/g)].map((m) => m[1]))];
  for (const [theme, css] of Object.entries(manualThemes())) {
    const copied = tokens(css, 'sf-');
    assert.deepEqual([...copied.keys()].sort(), used.sort(), `${theme}: colors used`);
    const expected = tokens(appThemes[theme], '');
    for (const [name, value] of copied) assert.equal(value, expected.get(name), `${theme} ${name}`);
  }
});

// Starlight puts its inverted text on these two backgrounds, for example in
// the "Skip to content" link, which only shows on keyboard focus.
test('inverted text is readable on its backgrounds', () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const starlight = tokens(manualCss(), 'sl-color-');
  for (const [theme, css] of Object.entries(manualThemes())) {
    const colors = tokens(css, 'sf-');
    const color = (name) => {
      const hex = colors.get(/^var\(--sf-([a-z-]+)\)$/.exec(starlight.get(name))?.[1]);
      assert.match(hex ?? '', /^#[0-9a-f]{6}$/, `${theme} ${name}`);
      return luminance(hex);
    };
    for (const background of ['text-accent', 'bg-accent']) {
      const [dark, light] = [color('text-invert'), color(background)].sort((a, b) => a - b);
      const contrast = (light + 0.05) / (dark + 0.05);
      assert.ok(contrast >= 4.5, `${theme} ${background}: ${contrast.toFixed(1)}:1`);
    }
  }
});

// The demo pages (spec `user-manual`, "QR Codes of the Demo"). Their data is
// src/data/demo-qr.json, which an API test keeps equal to the demo dataset.
const demo = JSON.parse(readFileSync(join(root, 'src', 'data', 'demo-qr.json'), 'utf8'));

// Each QR on the page, by the code in its data-code attribute, as the set of
// its dark modules ("x,y").
function qrCodesOn(html) {
  const found = new Map();
  for (const [, code, body] of html.matchAll(
    /<svg\b[^>]*\bdata-code="([^"]+)"[^>]*>([\s\S]*?)<\/svg>/g,
  )) {
    // Dark modules on a white quiet zone, as a reader needs them.
    const quiet = /<rect\b[^>]*\bclass="quiet"[^>]*>/.exec(body)?.[0] ?? '';
    assert.equal(attributes(quiet, 'fill')[0], '#fff', `${code}: quiet zone`);
    const tags = [...body.matchAll(/<rect\b[^>]*\bclass="m"[^>]*>/g)].map(([tag]) => tag);
    for (const tag of tags) assert.equal(attributes(tag, 'fill')[0], '#000', `${code}: module`);
    const modules = tags.map((tag) => `${attributes(tag, 'x')[0]},${attributes(tag, 'y')[0]}`);
    assert.ok(!found.has(code), `${code} appears twice`);
    found.set(code, new Set(modules));
  }
  return found;
}

test('the QR page shows every demo extinguisher, each QR holding only its code', () => {
  const codes = demo.communities.flatMap((community) => community.extinguishers.map((e) => e.code));
  assert.ok(codes.length > 0);
  for (const locale of LOCALES) {
    const html = read(locale, 'demo', 'qr', 'index.html');
    const shown = qrCodesOn(html);
    assert.deepEqual([...shown.keys()].sort(), [...codes].sort(), `${locale}: codes`);
    for (const code of codes) {
      const { modules } = QRCode.create(code, { errorCorrectionLevel: 'H' });
      const expected = new Set();
      for (let y = 0; y < modules.size; y++) {
        for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) expected.add(`${x},${y}`);
      }
      assert.deepEqual(shown.get(code), expected, `${locale}: ${code}`);
    }
  }
});

test('the QR page names, for each community, the accounts that can use its codes', () => {
  const ownCommunityOnly = {
    es: 'Cada código solo funciona en una sesión de su propia comunidad.',
    ca: 'Cada codi només funciona en una sessió de la seva pròpia comunitat.',
    en: 'Each code works only in a session of its own community.',
  };
  for (const locale of LOCALES) {
    const html = read(locale, 'demo', 'qr', 'index.html');
    assert.ok(html.includes(demo.password), `${locale}: password`);
    assert.ok(html.includes(ownCommunityOnly[locale]), `${locale}: own community only`);
    for (const community of demo.communities) {
      const section = html.slice(html.indexOf(`>${community.name}<`));
      assert.ok(section.length < html.length, `${locale}: ${community.name}`);
      const next = demo.communities
        .map((other) => section.indexOf(`>${other.name}<`, 1))
        .filter((at) => at > 0);
      const own = section.slice(0, next.length ? Math.min(...next) : undefined);
      // Exactly its own accounts, each under its own role: none missing,
      // none in the wrong list and no other one.
      for (const role of ['technicians', 'representatives']) {
        const list = new RegExp(`<dd\\b[^>]*data-accounts="${role}"[^>]*>([\\s\\S]*?)</dd>`).exec(
          own,
        );
        assert.ok(list, `${locale}: ${community.name}: ${role}`);
        const shown = new Set(list[1].match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []);
        assert.deepEqual(shown, new Set(community[role]), `${locale}: ${community.name}: ${role}`);
      }
      const all = new Set(own.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []);
      const expected = new Set([...community.technicians, ...community.representatives]);
      assert.deepEqual(all, expected, `${locale}: ${community.name}`);
    }
  }
});

test('the demo tour lists the public accounts and their password', () => {
  for (const locale of LOCALES) {
    const html = read(locale, 'demo', 'tour', 'index.html');
    assert.ok(html.includes(demo.password), `${locale}: password`);
    for (const { email } of demo.accounts) assert.ok(html.includes(email), `${locale}: ${email}`);
  }
});

test('no page shows an account outside the demo, or another password', () => {
  for (const page of pages()) {
    const html = readFileSync(page, 'utf8');
    const emails = new Set(html.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []);
    for (const email of emails) {
      assert.match(email, /@demo\.sf-manager\.example$/, `${relative(dist, page)}: ${email}`);
    }
    assert.ok(!html.includes('sf-manager-dev-1'), relative(dist, page));
  }
});

// The screenshots kept in the repository (S6): lossless WebP at twice the
// resolution, one folder per language, taken by scripts/capture.mjs.
const shotsDir = join(root, 'src', 'assets', 'screenshots');
const shotFiles = (locale) =>
  readdirSync(join(shotsDir, locale))
    .filter((name) => !name.startsWith('.'))
    .sort();

// The size in a lossless WebP's header (VP8L), or null for any other kind.
function losslessSize(path) {
  const bytes = readFileSync(path);
  if (bytes.toString('ascii', 0, 4) !== 'RIFF') return null;
  if (bytes.toString('ascii', 8, 16) !== 'WEBPVP8L') return null;
  const bits = bytes.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

test('the manual keeps every screenshot of its sets, lossless, in each language', () => {
  const expected = MANUAL_SHOTS.map((shot) => `${shot.name}.webp`).sort();
  for (const locale of LOCALES) {
    assert.deepEqual(shotFiles(locale), expected, locale);
    for (const shot of MANUAL_SHOTS) {
      const size = losslessSize(join(shotsDir, locale, `${shot.name}.webp`));
      assert.ok(size, `${locale}/${shot.name}: not lossless WebP`);
      const { width, height } = VIEWPORTS[shot.viewport];
      // A clip is a part of the screen, still at twice its resolution.
      if (shot.clip) {
        const even = size.width % 2 === 0 && size.height % 2 === 0;
        const inside = size.width <= width * 2 && size.height <= height * 2;
        assert.ok(even && inside, `${locale}/${shot.name}: ${size.width}x${size.height}`);
        continue;
      }
      assert.deepEqual(size, { width: width * 2, height: height * 2 }, `${locale}/${shot.name}`);
    }
  }
});

// The `data-shot` value (`<language>/<name>`) and the alternative text of
// each screenshot a built page shows.
const shotsOn = (html) =>
  [...html.matchAll(/<img\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes('data-shot='))
    .map((tag) => ({ shot: attributes(tag, 'data-shot')[0], alt: attributes(tag, 'alt')[0] }));

test('each page shows the same screenshots, in its own language, with alternative text', () => {
  const shown = new Set();
  for (const slug of slugsOf('es')) {
    const path = slug.replace(/(^|\/)index$/, '');
    const names = LOCALES.map((locale) => {
      const shots = shotsOn(read(locale, path, 'index.html'));
      for (const { shot, alt } of shots) {
        assert.ok(shot.startsWith(`${locale}/`), `${locale}/${slug}: ${shot}`);
        assert.ok(alt?.trim(), `${locale}/${slug}: ${shot} has no alternative text`);
        shown.add(shot);
      }
      return shots.map(({ shot }) => shot.slice(locale.length + 1));
    });
    assert.deepEqual(names[1], names[0], `ca/${slug}`);
    assert.deepEqual(names[2], names[0], `en/${slug}`);
  }
  for (const locale of LOCALES) {
    for (const file of shotFiles(locale)) {
      const shot = `${locale}/${file.replace(/\.webp$/, '')}`;
      assert.ok(shown.has(shot), `${shot}: shown nowhere`);
    }
  }
});

// Only Screenshot.astro marks a screenshot with its language. A Markdown
// image of one would escape the check above, so none may appear without it.
test('every screenshot on a page goes through the Screenshot component', () => {
  const names = new Set(MANUAL_SHOTS.map((shot) => shot.name));
  const unmarked = pages().flatMap((page) =>
    [...withoutCode(readFileSync(page, 'utf8')).matchAll(/<img\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !tag.includes('data-shot='))
      .filter((tag) =>
        [...attributes(tag, 'src'), ...attributes(tag, 'srcset')].some((value) =>
          value
            .split(',')
            .map((candidate) => candidate.trim().split(/\s+/)[0].split('/').pop())
            .some((file) => names.has(file.split('.')[0]) && file.endsWith('.webp')),
        ),
      )
      .map((tag) => `${relative(dist, page)}: ${tag}`),
  );
  assert.deepEqual(unmarked, []);
});
