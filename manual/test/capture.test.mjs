// The capture script's guards (S7 in odd/tasks/user-manual.md): it works
// only on the local copy, gives its processes only its own settings, and
// proves that dotenv loaded nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  INHERITED,
  assertManualCopy,
  assertNothingLoaded,
  environment,
  parseLocales,
} from '../scripts/copy.mjs';

const copy = {
  databaseUrl: 'postgresql://sfmanager:sfmanager@localhost:5432/sfmanager_manual',
  apiPort: 3100,
  webPort: 5180,
};

test('the capture script accepts only the manual languages', () => {
  assert.deepEqual(parseLocales('es,ca,en'), ['es', 'ca', 'en']);
  assert.deepEqual(parseLocales('es, ca'), ['es', 'ca']);
  for (const value of ['fr', 'es,,ca', 'ES']) assert.throws(() => parseLocales(value), value);
});

test('the capture script accepts only the local copy', () => {
  assert.doesNotThrow(() => assertManualCopy(copy));
  for (const databaseUrl of [
    'postgresql://sfmanager:sfmanager@localhost:5432/sfmanager',
    'postgresql://sfmanager:sfmanager@localhost:5432/sfmanager_manual_x',
    'postgresql://u:p@db.example.com:5432/sfmanager_manual',
  ]) {
    assert.throws(() => assertManualCopy({ ...copy, databaseUrl }), databaseUrl);
  }
  assert.throws(() => assertManualCopy({ ...copy, apiPort: 3000 }));
  assert.throws(() => assertManualCopy({ ...copy, webPort: 5173 }));
});

test('the capture script stops unless dotenv loaded nothing from the empty file', () => {
  for (const line of [
    '◇ injected env (0) from ../tmp/x/empty.env',
    '◇ injected env (0) from C:\\Users\\x\\AppData\\Local\\Temp\\sf-manual-files-ab\\empty.env',
    '◇ injected env (0) from C:\\Users\\John Doe\\AppData\\Local\\Temp\\sf-manual-files-ab\\empty.env',
    'Nest starting\n◇ injected env (0) from ../tmp/x/empty.env\nNest started',
  ]) {
    assert.doesNotThrow(() => assertNothingLoaded(line, 'seed'), line);
  }
  assert.throws(() => assertNothingLoaded('◇ injected env (3) from ../tmp/x/empty.env', 'API'));
  assert.throws(() => assertNothingLoaded('◇ injected env (0) from apps/api/.env', 'API'));
  assert.throws(() => assertNothingLoaded('Nest application successfully started', 'API'));
  // A second load, from any other file, is caught too.
  assert.throws(() =>
    assertNothingLoaded(
      '◇ injected env (0) from ../tmp/x/empty.env\n◇ injected env (7) from apps/api/.env',
      'API',
    ),
  );
});

test("the copy's processes get only their own settings", () => {
  const saved = { ...process.env };
  try {
    Object.assign(process.env, {
      DATABASE_URL: 'postgresql://u:p@localhost:5432/sfmanager',
      DOTENV_PATH: 'apps/api/.env',
      DOTENV_CONFIG_OVERRIDE: 'true',
      DOTENV_QUIET: 'true',
      SMTP_HOST: 'smtp.example.com',
    });
    const env = environment('/tmp/files', '/tmp/empty.env');
    const own = [
      'DOTENV_CONFIG_PATH',
      'DOTENV_CONFIG_QUIET',
      'NODE_ENV',
      'DATABASE_URL',
      'PORT',
      'CORS_ORIGIN',
      'JWT_SECRET',
      'THROTTLE_KEY_SECRET',
      'FILE_STORAGE_DIR',
      'SMTP_HOST',
      'SMTP_PORT',
      'DEMO_MODE',
      'API_DOCS_ENABLED',
      'TRUST_PROXY',
      'LOGIN_RATE_LIMIT_MAX_ATTEMPTS',
      'LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES',
      'SEED_ADMIN_EMAIL',
      'SEED_ADMIN_PASSWORD',
      'VITE_API_BASE_URL',
    ];
    assert.deepEqual(Object.keys(env).sort(), [...INHERITED, ...own].sort());
    assert.doesNotThrow(() =>
      assertManualCopy({ databaseUrl: env.DATABASE_URL, apiPort: 3100, webPort: 5180 }),
    );
    assert.equal(env.SMTP_HOST, 'localhost');
    assert.equal(env.SMTP_PORT, '1025');
    assert.equal(env.DOTENV_CONFIG_PATH, '/tmp/empty.env');
    assert.notEqual(
      env.SEED_ADMIN_PASSWORD,
      environment('/tmp/files', '/tmp/empty.env').SEED_ADMIN_PASSWORD,
    );
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});
