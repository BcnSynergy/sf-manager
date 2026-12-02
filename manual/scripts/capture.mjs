// Takes the manual's screenshots from a local, throwaway copy of the app
// (spec `user-manual`; S6 and S7 in odd/tasks/user-manual.md).
//
//   node scripts/capture.mjs --set pilot --locales es,ca,en --out <folder>
//
// For each language it creates the database `sfmanager_manual` in the
// docker compose Postgres, migrates it, seeds the public demo dataset and a
// fictitious administrator with a random password, starts the API and the
// web app on their own ports, signs in with the demo accounts, takes the
// screenshots, then stops both and drops the database and its files. It
// never touches another database: it refuses any other name or host.
//
// Nothing comes from apps/api/.env: every variable the API reads is set
// here, and dotenv is pointed at an empty file, which the script checks in
// the API's own log before the first screenshot. E-mail goes only to the
// local Mailpit. Needs the API built (`npm run build -w apps/api`), Docker
// running and Google Chrome installed.

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { SETS } from './shots.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const DATABASE = 'sfmanager_manual';
const DATABASE_URL = `postgresql://sfmanager:sfmanager@localhost:5432/${DATABASE}`;
const API_PORT = 3100;
const WEB_PORT = 5180;
const DEV_PORTS = new Set([3000, 5173]);
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const DEMO_PASSWORD = 'sf-manager-demo-1';

// Refuses anything but the local copy (S7).
export function assertManualCopy({ databaseUrl, apiPort, webPort }) {
  const url = new URL(databaseUrl);
  if (url.pathname !== `/${DATABASE}`)
    throw new Error(`Refusing database ${url.pathname.slice(1)}`);
  if (!['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error(`Refusing host ${url.hostname}`);
  for (const port of [apiPort, webPort]) {
    if (DEV_PORTS.has(port)) throw new Error(`Refusing the dev port ${port}`);
  }
}

// dotenv's own line, "injected env (0) from empty.env", shows that it read
// only the empty file and set nothing (S7).
export function assertNothingLoaded(log, label) {
  if (!/injected env \(0\) from \S*empty\.env/.test(log)) {
    throw new Error(`${label} may have read a .env file:\n${log}`);
  }
}

const run = (command, args, env, label) => {
  const result = spawnSync(command, args, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return `${result.stdout}\n${result.stderr}`;
};

const psql = (args, label) =>
  run('docker', ['compose', 'exec', '-T', 'postgres', ...args], process.env, label);

function environment(storage, emptyEnvFile) {
  return {
    // Only what the tools need from this shell; nothing of the app's.
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    ComSpec: process.env.ComSpec,
    PATHEXT: process.env.PATHEXT,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    DOTENV_CONFIG_PATH: emptyEnvFile,
    // dotenv 18 is silent by default; its one line proves what it loaded.
    DOTENV_CONFIG_QUIET: 'false',
    NODE_ENV: 'development',
    DATABASE_URL,
    PORT: String(API_PORT),
    CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
    JWT_SECRET: randomBytes(32).toString('hex'),
    THROTTLE_KEY_SECRET: randomBytes(32).toString('hex'),
    FILE_STORAGE_DIR: storage,
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    DEMO_MODE: 'true',
    API_DOCS_ENABLED: 'false',
    TRUST_PROXY: 'false',
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: '1000',
    LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES: '1000',
    SEED_ADMIN_EMAIL: 'admin@manual.sf-manager.example',
    SEED_ADMIN_PASSWORD: `${randomBytes(18).toString('base64url')}Aa1!`,
    VITE_API_BASE_URL: `http://localhost:${API_PORT}`,
  };
}

function start(command, args, env, label) {
  const child = spawn(command, args, { cwd: REPO, env, shell: process.platform === 'win32' });
  child.log = '';
  child.stdout.on('data', (chunk) => (child.log += chunk));
  child.stderr.on('data', (chunk) => (child.log += chunk));
  child.label = label;
  return child;
}

function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  else child.kill('SIGTERM');
}

async function waitFor(url, child) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(`${child.label} exited:\n${child.log}`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  throw new Error(`${child.label} did not start:\n${child.log}`);
}

async function signIn(page, email) {
  await page.goto(`http://localhost:${WEB_PORT}/login`);
  await page.fill('#login-email-input', email);
  await page.fill('#login-password-input', DEMO_PASSWORD);
  await page.click('[data-testid="login-submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

async function capture(browser, locale, shots, out) {
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: VIEWPORTS[shot.viewport],
      deviceScaleFactor: 2,
      colorScheme: 'light',
      isMobile: shot.viewport === 'mobile',
      hasTouch: shot.viewport === 'mobile',
    });
    await context.addInitScript((value) => {
      localStorage.setItem('sf-manager.locale', value);
    }, locale);
    const page = await context.newPage();
    if (shot.account) await signIn(page, shot.account);
    await page.goto(`http://localhost:${WEB_PORT}${shot.path}`);
    await page.waitForSelector(shot.ready);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    // On a phone the menu comes first; show the page's own content.
    if (shot.viewport === 'mobile') {
      await page.evaluate(() => document.querySelector('main')?.scrollIntoView());
    }
    // Lossless WebP (the user's choice in L41): about 29% of the PNG's size,
    // pixel for pixel the same image.
    const file = join(out, locale, `${shot.name}.webp`);
    await sharp(await page.screenshot())
      .webp({ lossless: true })
      .toFile(file);
    console.log(`  ${locale}/${shot.name}.webp`);
    await context.close();
  }
}

async function captureLocale(locale, shots, out) {
  const storage = mkdtempSync(join(tmpdir(), 'sf-manual-files-'));
  const emptyEnvFile = join(storage, 'empty.env');
  writeFileSync(emptyEnvFile, '');
  const env = environment(join(storage, 'files'), emptyEnvFile);
  assertManualCopy({ databaseUrl: env.DATABASE_URL, apiPort: API_PORT, webPort: WEB_PORT });
  let api;
  let web;
  try {
    psql(['dropdb', '-U', 'sfmanager', '--if-exists', DATABASE], 'dropdb');
    psql(['createdb', '-U', 'sfmanager', DATABASE], 'createdb');
    const migrated = run(
      'npm',
      ['exec', '-w', 'apps/api', '--', 'prisma', 'migrate', 'deploy'],
      env,
      'migrate',
    );
    assertNothingLoaded(migrated, 'migrate');
    run(
      'npm',
      ['run', 'seed:demo', '-w', 'apps/api'],
      { ...env, SEED_DEMO_DATA: 'true' },
      'demo seed',
    );

    api = start('node', ['apps/api/dist/main.js'], env, 'API');
    web = start(
      'npm',
      ['run', 'dev', '-w', 'apps/web', '--', '--port', String(WEB_PORT), '--strictPort'],
      env,
      'web',
    );
    await waitFor(`http://localhost:${API_PORT}/`, api);
    await waitFor(`http://localhost:${WEB_PORT}/`, web);
    // S7: the API loaded nothing from a .env file.
    assertNothingLoaded(api.log, 'API');

    mkdirSync(join(out, locale), { recursive: true });
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
      await capture(browser, locale, shots, out);
    } finally {
      await browser.close();
    }
  } finally {
    stop(web);
    stop(api);
    psql(['dropdb', '-U', 'sfmanager', '--if-exists', DATABASE], 'dropdb');
    rmSync(storage, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { values } = parseArgs({
    options: {
      set: { type: 'string', default: 'pilot' },
      locales: { type: 'string', default: 'es,ca,en' },
      out: { type: 'string' },
    },
  });
  const shots = SETS[values.set];
  if (!shots) throw new Error(`Unknown set ${values.set}`);
  if (!values.out) throw new Error('Pass --out <folder>');
  for (const locale of values.locales.split(',')) {
    console.log(`${locale}:`);
    await captureLocale(locale, shots, resolve(values.out));
  }
}
