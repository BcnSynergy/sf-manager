// The local copy the capture script works on (S7 in
// odd/tasks/user-manual.md): its settings and the guards that keep it away
// from any other database or configuration. Kept apart from the browser
// code, so the checks can load it without Playwright or sharp.

import { randomBytes } from 'node:crypto';

export const DATABASE = 'sfmanager_manual';
export const DATABASE_URL = `postgresql://sfmanager:sfmanager@localhost:5432/${DATABASE}`;
export const API_PORT = 3100;
export const WEB_PORT = 5180;
const DEV_PORTS = new Set([3000, 5173]);
export const LOCALES = ['es', 'ca', 'en'];

// Refuses anything but the local copy.
export function assertManualCopy({ databaseUrl, apiPort, webPort }) {
  const url = new URL(databaseUrl);
  if (url.pathname !== `/${DATABASE}`) {
    throw new Error(`Refusing database ${url.pathname.slice(1)}`);
  }
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error(`Refusing host ${url.hostname}`);
  }
  for (const port of [apiPort, webPort]) {
    if (DEV_PORTS.has(port)) throw new Error(`Refusing the dev port ${port}`);
  }
}

// dotenv's own line, "injected env (0) from <...>empty.env", shows that it
// read only the empty file and set nothing. Every such line must say so, in
// case a process ever loads dotenv twice. The path may contain spaces.
export function assertNothingLoaded(log, label) {
  const lines = log.split(/\r?\n/).filter((line) => line.includes('injected env ('));
  const clean = (line) => /injected env \(0\) from .*empty\.env\s*$/.test(line);
  if (lines.length === 0 || !lines.every(clean)) {
    throw new Error(`${label} may have read a .env file:\n${log}`);
  }
}

export function parseLocales(value) {
  const locales = value.split(',').map((locale) => locale.trim());
  for (const locale of locales) {
    if (!LOCALES.includes(locale)) throw new Error(`Unknown locale "${locale}"; use ${LOCALES}`);
  }
  return locales;
}

// The only variables the copy's processes get: what the tools need from this
// shell, and the app's own settings. Nothing else of this shell's is passed
// on, so no DATABASE_URL or DOTENV_* set here can leak in. The app's other
// variables keep their defaults in code, because dotenv reads only the empty
// file.
export const INHERITED = [
  'PATH',
  'SystemRoot',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'APPDATA',
  'LOCALAPPDATA',
  'USERPROFILE',
  'HOME',
];

export function environment(storage, emptyEnvFile) {
  const inherited = Object.fromEntries(INHERITED.map((name) => [name, process.env[name]]));
  return {
    ...inherited,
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
    // Mail can only reach the local Mailpit.
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    DEMO_MODE: 'true',
    API_DOCS_ENABLED: 'false',
    TRUST_PROXY: 'false',
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: '1000',
    LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES: '1000',
    // A fictitious administrator with a random password, never printed.
    SEED_ADMIN_EMAIL: 'admin@manual.sf-manager.example',
    SEED_ADMIN_PASSWORD: `${randomBytes(18).toString('base64url')}Aa1!`,
    VITE_API_BASE_URL: `http://localhost:${API_PORT}`,
  };
}
