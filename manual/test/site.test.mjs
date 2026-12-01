// Checks the built manual (spec `user-manual`): run `npm run build` first.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
    assert.equal(languages[locale].page_count, slugsOf(locale).length, locale);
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
      const targetFile = path.endsWith('/') ? join(file, 'index.html') : file;
      let found = path.startsWith(BASE) && existsSync(targetFile);
      // A link to a section needs that section in the target page.
      if (found && url.hash.length > 1 && targetFile.endsWith('.html')) {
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
    const html = readFileSync(page, 'utf8');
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

test('the license of each font family is published with the fonts', () => {
  const source = join(root, '..', 'apps', 'web', 'src', 'assets', 'fonts');
  const licenses = readdirSync(source).filter((name) => name.endsWith('-OFL.txt'));
  assert.equal(licenses.length, 3);
  for (const name of licenses) {
    assert.equal(read('fonts', name), readFileSync(join(source, name), 'utf8'), name);
  }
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
