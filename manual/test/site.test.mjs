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

const slugsOf = (locale) =>
  filesIn(join(docs, locale))
    .map((path) => relative(join(docs, locale), path).split(sep).join('/'))
    .map((path) => path.replace(/\.mdx?$/, ''))
    .sort();

const pages = () => filesIn(dist).filter((path) => path.endsWith('.html'));
const read = (...path) => readFileSync(join(dist, ...path), 'utf8');

// The value of each `name="..."` attribute in some HTML.
const attributes = (html, name) =>
  [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);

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

test('search has an index for each language', () => {
  const entry = JSON.parse(read('pagefind', 'pagefind-entry.json'));
  assert.deepEqual(Object.keys(entry.languages).sort(), [...LOCALES].sort());
});

test('the address without a language leads to Spanish', () => {
  assert.match(read('index.html'), /url=\/sf-manager\/es\/?"/);
});

test('every internal link, image, script and style exists under the base path', () => {
  const broken = [];
  for (const page of pages()) {
    let html = readFileSync(page, 'utf8');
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
      const found =
        path.startsWith(BASE) &&
        (path.endsWith('/') ? existsSync(join(file, 'index.html')) : existsSync(file));
      if (!found) broken.push(`${relative(dist, page)} -> ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('scripts, styles, fonts and images load only from the manual', () => {
  const external = [];
  for (const page of pages()) {
    const html = readFileSync(page, 'utf8');
    const loaded = [...html.matchAll(/<(?:script|img|source|link)\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !/rel="(?:canonical|alternate|sitemap)"/.test(tag));
    for (const tag of loaded) {
      for (const target of [...attributes(tag, 'src'), ...attributes(tag, 'href')]) {
        if (/^(?:https?:)?\/\//.test(target)) external.push(`${relative(dist, page)}: ${target}`);
      }
    }
  }
  for (const file of filesIn(dist).filter((path) => path.endsWith('.css'))) {
    if (/url\(["']?(?:https?:)?\/\//.test(readFileSync(file, 'utf8'))) {
      external.push(relative(dist, file));
    }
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
    [...readFileSync(page, 'utf8').matchAll(/<img\b[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => !/\salt(?:=|\s|>|\/)/.test(tag))
      .map((tag) => `${relative(dist, page)}: ${tag}`),
  );
  assert.deepEqual(missing, []);
});

// src/styles/manual.css repeats the app's color tokens (`--sf-ground` and so
// on), because the app's only stylesheet cannot be loaded here.
test('the colors match the app', () => {
  const app = readFileSync(join(root, '..', 'apps', 'web', 'src', 'index.css'), 'utf8');
  const manual = readFileSync(join(root, 'src', 'styles', 'manual.css'), 'utf8');
  const appDarkAt = app.indexOf('@media (prefers-color-scheme: dark)');
  const manualLightAt = manual.indexOf("[data-theme='light']");
  assert.ok(appDarkAt > 0 && manualLightAt > 0);
  // The app's light values come first; the manual's dark ones do, as in Starlight.
  const themes = {
    light: [app.slice(0, appDarkAt), manual.slice(manualLightAt)],
    dark: [app.slice(appDarkAt), manual.slice(0, manualLightAt)],
  };
  const tokens = (css, prefix) =>
    [...css.matchAll(new RegExp(`^\\s*--${prefix}([a-z-]+):\\s*(#[0-9a-f]{6});`, 'gm'))].map(
      (match) => [match[1], match[2]],
    );
  for (const [theme, [appCss, manualCss]] of Object.entries(themes)) {
    const expected = new Map(tokens(appCss, '').reverse());
    const copied = tokens(manualCss, 'sf-');
    assert.ok(copied.length >= 8, `${theme}: ${copied.length} colors`);
    for (const [name, value] of copied) assert.equal(value, expected.get(name), `${theme} ${name}`);
  }
});
