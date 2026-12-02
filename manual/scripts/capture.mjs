// Takes the manual's screenshots from a local, throwaway copy of the app
// (spec `user-manual`; S6 and S7 in odd/tasks/user-manual.md).
//
//   node scripts/capture.mjs --set introduction --locales es,ca,en --out <folder>
//
// For each language it creates the database `sfmanager_manual` in the
// docker compose Postgres, migrates it, seeds the public demo dataset and a
// fictitious administrator with a random password, starts the API and the
// web app on their own ports, signs in with the demo accounts, takes the
// screenshots, then stops both and drops the database and its files. It
// never touches another database: it refuses any other name or host.
//
// Nothing comes from apps/api/.env: the processes get only the variables in
// copy.mjs (the app's others keep their defaults in code), and dotenv is
// pointed at an empty file, which the script checks in the migration's, the
// seed's and the API's own logs before the first screenshot. E-mail goes
// only to the local Mailpit. Needs the repository built (`npm run build` at
// its root), the docker compose Postgres running and Google Chrome
// installed. A failed run keeps the screenshots it had already taken.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import {
  API_PORT,
  WEB_PORT,
  assertManualCopy,
  assertNothingLoaded,
  environment,
  parseLocales,
} from './copy.mjs';
import { ADMIN, SETS, VIEWPORTS } from './shots.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// The margin around a clipped element, in CSS pixels.
const CLIP_MARGIN = 16;
// The browser's own language, so native fields (dates, file pickers) match
// the app's.
const BROWSER_LOCALES = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB' };
const DEMO_PASSWORD = 'sf-manager-demo-1';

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

// The main checkout's compose file: docker compose names the project after
// the folder that holds it, so a git worktree's own copy would name another
// project, whose Postgres is not running.
const MAIN_CHECKOUT = resolve(
  REPO,
  spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: REPO,
    encoding: 'utf8',
  }).stdout.trim(),
  '..',
);
const psql = (args, label) =>
  run(
    'docker',
    ['compose', '-f', join(MAIN_CHECKOUT, 'docker-compose.yml'), 'exec', '-T', 'postgres', ...args],
    process.env,
    label,
  );

function start(command, args, env, label) {
  // Its own process group on POSIX, so stop() also ends what npm starts.
  const child = spawn(command, args, {
    cwd: REPO,
    env,
    shell: process.platform === 'win32',
    detached: process.platform !== 'win32',
  });
  child.log = '';
  child.stdout.on('data', (chunk) => (child.log += chunk));
  child.stderr.on('data', (chunk) => (child.log += chunk));
  child.label = label;
  return child;
}

// Ends the process and everything it started, and waits until it exits,
// so the database is no longer in use when it is dropped.
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((done) => child.once('exit', done));
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  else process.kill(-child.pid, 'SIGTERM');
  const timeout = new Promise((done) => setTimeout(() => done('timeout'), 10_000));
  if ((await Promise.race([exited, timeout])) === 'timeout' && process.platform !== 'win32') {
    process.kill(-child.pid, 'SIGKILL');
    await exited;
  }
}

// Nothing may answer on a port before the copy starts there: otherwise the
// browser would send the demo accounts to whatever is listening.
async function assertPortFree(port) {
  try {
    await fetch(`http://localhost:${port}/`);
  } catch {
    return;
  }
  throw new Error(`Port ${port} is already in use; stop what runs there first.`);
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

async function signIn(page, { email, password }) {
  await page.goto(`http://localhost:${WEB_PORT}/login`);
  await page.fill('#login-email-input', email);
  await page.fill('#login-password-input', password);
  await page.click('[data-testid="login-submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

// The area of the element, with a margin, inside the page.
async function clipAround(page, selector) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  const x = Math.max(0, box.x - CLIP_MARGIN);
  const y = Math.max(0, box.y - CLIP_MARGIN);
  const { width, height } = page.viewportSize();
  return {
    x,
    y,
    width: Math.min(width, box.x + box.width + CLIP_MARGIN) - x,
    height: Math.min(height, box.y + box.height + CLIP_MARGIN) - y,
  };
}

// The demo accounts share the public password; ADMIN is the copy's own
// fictitious administrator, whose password stays in memory.
const credentials = (account, admin) =>
  account === ADMIN ? admin : { email: account, password: DEMO_PASSWORD };

async function capture(browser, locale, shots, out, admin) {
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: VIEWPORTS[shot.viewport],
      deviceScaleFactor: 2,
      colorScheme: 'light',
      locale: BROWSER_LOCALES[locale],
      isMobile: shot.viewport === 'mobile',
      hasTouch: shot.viewport === 'mobile',
    });
    await context.addInitScript((value) => {
      localStorage.setItem('sf-manager.locale', value);
    }, locale);
    const page = await context.newPage();
    if (shot.account) await signIn(page, credentials(shot.account, admin));
    await page.goto(`http://localhost:${WEB_PORT}${shot.path}`);
    // Reaches the record the shot shows, or sets it up, from that page.
    if (shot.prepare) await shot.prepare(page);
    await page.waitForSelector(shot.ready);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    // On a phone the menu comes first; show the page's own content. On a
    // desktop, show the page from its top, whatever a prepare step clicked.
    if (shot.viewport === 'mobile') {
      await page.evaluate(() => document.querySelector('main')?.scrollIntoView());
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    // Lossless WebP (the user's choice in L41): about 29% of the PNG's size,
    // pixel for pixel the same image.
    const file = join(out, locale, `${shot.name}.webp`);
    const clip = shot.clip && (await clipAround(page, shot.clip));
    await sharp(await page.screenshot({ clip }))
      .webp({ lossless: true })
      .toFile(file);
    console.log(`  ${locale}/${shot.name}.webp`);
    await context.close();
  }
}

// Runs every cleanup step even when one fails, and reports the failures
// after the error that stopped the capture, never instead of it.
async function cleanUp(steps) {
  const failures = [];
  for (const [label, step] of steps) {
    try {
      await step();
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
    }
  }
  return failures;
}

// Ctrl+C or a stop signal runs the same cleanup before the script ends: on
// POSIX the servers are in their own process group and would keep running.
let interrupted;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    const failures = (await interrupted?.()) ?? [];
    if (failures.length) console.error(`Cleanup failed: ${failures.join('; ')}`);
    process.exit(130);
  });
}

async function captureLocale(locale, shots, out) {
  const storage = mkdtempSync(join(tmpdir(), 'sf-manual-files-'));
  const emptyEnvFile = join(storage, 'empty.env');
  writeFileSync(emptyEnvFile, '');
  const env = environment(join(storage, 'files'), emptyEnvFile);
  assertManualCopy({ databaseUrl: env.DATABASE_URL, apiPort: API_PORT, webPort: WEB_PORT });
  // The database the commands below drop and create is the one just checked.
  const database = new URL(env.DATABASE_URL).pathname.slice(1);
  const drop = () =>
    psql(['dropdb', '-U', 'sfmanager', '--if-exists', '--force', database], 'dropdb');
  let api;
  let web;
  let failure;
  // Only a run that got past the port checks drops the database: a second
  // run started by mistake must not end the first one's.
  let owned = false;
  const cleanup = () =>
    cleanUp([
      ['web', () => stop(web)],
      ['API', () => stop(api)],
      ['dropdb', () => owned && drop()],
      ['files', () => rmSync(storage, { recursive: true, force: true })],
    ]);
  interrupted = cleanup;
  try {
    await assertPortFree(API_PORT);
    await assertPortFree(WEB_PORT);
    owned = true;
    drop();
    psql(['createdb', '-U', 'sfmanager', database], 'createdb');
    const migrated = run(
      'npm',
      ['exec', '-w', 'apps/api', '--', 'prisma', 'migrate', 'deploy'],
      env,
      'migrate',
    );
    assertNothingLoaded(migrated, 'migrate');
    const seeded = run(
      'npm',
      ['run', 'seed:demo', '-w', 'apps/api'],
      { ...env, SEED_DEMO_DATA: 'true' },
      'demo seed',
    );
    assertNothingLoaded(seeded, 'demo seed');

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
    const browser = await chromium.launch({
      channel: 'chrome',
      args: [`--lang=${BROWSER_LOCALES[locale]}`],
    });
    try {
      await capture(browser, locale, shots, out, {
        email: env.SEED_ADMIN_EMAIL,
        password: env.SEED_ADMIN_PASSWORD,
      });
    } finally {
      await browser.close();
    }
  } catch (error) {
    failure = error;
  }
  interrupted = undefined;
  const failures = await cleanup();
  if (failure) {
    if (failures.length) failure.message += `\nCleanup also failed: ${failures.join('; ')}`;
    throw failure;
  }
  if (failures.length) throw new Error(`Cleanup failed: ${failures.join('; ')}`);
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
  for (const locale of parseLocales(values.locales)) {
    console.log(`${locale}:`);
    await captureLocale(locale, shots, resolve(values.out));
  }
}
