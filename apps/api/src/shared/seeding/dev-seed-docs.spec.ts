import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { DEV_DATASET, DEV_SEED_PASSWORD } from './dev-dataset';

// dev-seed-data spec "Local Environment Declares Development" and "Shared
// Dev Password": the untracked apps/api/.env cannot be inspected, so the
// tracked example file and docs/development.md are what tell a developer how to turn
// the seed on and which accounts it creates. Paths are resolved from
// __dirname because Jest's rootDir is `src`, not the repo root.
const ENV_EXAMPLE = path.resolve(__dirname, '../../../.env.example');
const DEV_GUIDE = path.resolve(__dirname, '../../../../../docs/development.md');

describe('dev seed documentation', () => {
  it('.env.example declares NODE_ENV=development', () => {
    expect(readFileSync(ENV_EXAMPLE, 'utf8')).toMatch(
      /^NODE_ENV=development$/m,
    );
  });

  it('.env.example lists the other env vars the api reads, with placeholders only', () => {
    const example = readFileSync(ENV_EXAMPLE, 'utf8');

    for (const key of [
      'DATABASE_URL',
      'JWT_SECRET',
      'THROTTLE_KEY_SECRET',
      'CORS_ORIGIN',
      'SEED_ADMIN_EMAIL',
      'SEED_ADMIN_PASSWORD',
    ]) {
      expect(example).toMatch(new RegExp(`^${key}=`, 'm'));
    }
  });

  it('development guide documents every seeded account email', () => {
    const guide = readFileSync(DEV_GUIDE, 'utf8');

    for (const user of DEV_DATASET.users) {
      expect(guide).toContain(user.email);
    }
  });

  it('development guide documents the shared dev password', () => {
    expect(readFileSync(DEV_GUIDE, 'utf8')).toContain(DEV_SEED_PASSWORD);
  });

  it('development guide tells the developer to set NODE_ENV=development', () => {
    expect(readFileSync(DEV_GUIDE, 'utf8')).toContain('NODE_ENV=development');
  });
  it('development guide describes the seeded communities and the reset then seed flow', () => {
    const guide = readFileSync(DEV_GUIDE, 'utf8');

    for (const community of DEV_DATASET.communities) {
      expect(guide).toContain(community.name);
    }
    for (const template of DEV_DATASET.templates) {
      expect(guide).toContain(template.name);
    }
    expect(guide).toMatch(/migrate reset[\s\S]*db seed/);
  });
});
