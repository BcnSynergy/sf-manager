// The capture script's guards (S7 in odd/tasks/user-manual.md): it works
// only on the local copy and proves that dotenv loaded nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertManualCopy, assertNothingLoaded, parseLocales } from '../scripts/capture.mjs';

test('the capture script accepts only the manual languages', () => {
  assert.deepEqual(parseLocales('es,ca,en'), ['es', 'ca', 'en']);
  assert.deepEqual(parseLocales('es, ca'), ['es', 'ca']);
  for (const value of ['fr', 'es,,ca', 'ES']) assert.throws(() => parseLocales(value), value);
});

const copy = {
  databaseUrl: 'postgresql://sfmanager:sfmanager@localhost:5432/sfmanager_manual',
  apiPort: 3100,
  webPort: 5180,
};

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
  assert.doesNotThrow(() =>
    assertNothingLoaded('◇ injected env (0) from ../tmp/x/empty.env', 'API'),
  );
  assert.throws(() => assertNothingLoaded('◇ injected env (3) from ../tmp/x/empty.env', 'API'));
  assert.throws(() => assertNothingLoaded('◇ injected env (0) from apps/api/.env', 'API'));
  assert.throws(() => assertNothingLoaded('Nest application successfully started', 'API'));
});
