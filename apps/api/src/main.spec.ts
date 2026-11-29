import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// EN-199: the password reset drain and the late Prisma disconnect only run
// on SIGTERM because main.ts enables Nest's shutdown hooks. main.ts starts
// the server when imported, so its source is checked instead. Jest runs
// from apps/api (like the TD-8 guards, EN-50).
describe('main.ts', () => {
  it('enables the shutdown hooks', () => {
    const source = readFileSync(join(process.cwd(), 'src', 'main.ts'), 'utf8');

    expect(source).toMatch(/^\s*app\.enableShutdownHooks\(\);/m);
  });
});
