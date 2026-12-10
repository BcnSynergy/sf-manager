import { USER_REPOSITORY } from '../../modules/users/application/ports/user.repository.port';
import { InMemoryUserRepository } from '../../modules/users/application/use-cases/testing/in-memory-user.repository';
import { User } from '../../modules/users/domain/user.entity';
import { ID_GENERATOR } from '../application/ports/id-generator.port';
import { PASSWORD_HASHER } from '../application/ports/password-hasher.port';
import { SEED_ADMIN_FULL_NAME, seedAdmin } from './seed-admin';

const ADMIN_EMAIL = 'admin@sfmanager.local';

function contextWith(repository: InMemoryUserRepository) {
  let counter = 0;
  const providers = new Map<unknown, unknown>([
    [USER_REPOSITORY, repository],
    [ID_GENERATOR, { generate: () => `id-${++counter}` }],
    [
      PASSWORD_HASHER,
      { hash: (raw: string) => Promise.resolve(`hashed:${raw}`) },
    ],
  ]);
  return { get: <T>(token: unknown): T => providers.get(token) as T };
}

const env = {
  SEED_ADMIN_EMAIL: ADMIN_EMAIL,
  SEED_ADMIN_PASSWORD: 'seed-admin-pass-1',
} as NodeJS.ProcessEnv;

// signer-name S4: the seeded admin gets a fixed full name when it is first
// created, and a rerun keeps the name an existing admin already has.
describe('seedAdmin', () => {
  it('creates the system admin with the fixed full name', async () => {
    const repository = new InMemoryUserRepository();

    await seedAdmin(contextWith(repository), env, () => undefined);

    const admin = await repository.findByEmail(ADMIN_EMAIL);
    expect(SEED_ADMIN_FULL_NAME).toBe('System Administrator');
    expect(admin?.fullName).toBe('System Administrator');
    expect(admin?.role).toBe('SYSTEM_ADMIN');
  });

  it('keeps the full name of an existing admin on a rerun', async () => {
    const repository = new InMemoryUserRepository();
    repository.seed(
      new User({
        id: 'existing-admin',
        email: ADMIN_EMAIL,
        fullName: 'Renamed Admin',
        passwordHash: 'old-hash',
        role: 'SYSTEM_ADMIN',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      }),
    );

    await seedAdmin(contextWith(repository), env, () => undefined);

    const admin = await repository.findByEmail(ADMIN_EMAIL);
    expect(admin?.fullName).toBe('Renamed Admin');
    expect(admin?.role).toBe('SYSTEM_ADMIN');
  });

  // EN-293: the upsert revives a soft-deleted admin with the same email, and
  // dev-seed-data says an existing admin keeps its name, so a deleted one
  // keeps it too instead of being renamed "System Administrator".
  it('keeps the full name of a soft-deleted admin it revives', async () => {
    const repository = new InMemoryUserRepository();
    repository.seed(
      new User({
        id: 'deleted-admin',
        email: ADMIN_EMAIL,
        fullName: 'Renamed Admin',
        passwordHash: 'old-hash',
        role: 'SYSTEM_ADMIN',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: new Date(),
      }),
    );

    await seedAdmin(contextWith(repository), env, () => undefined);

    const admin = await repository.findByEmail(ADMIN_EMAIL);
    expect(admin?.fullName).toBe('Renamed Admin');
    expect(admin?.isDeleted).toBe(false);
  });
});
