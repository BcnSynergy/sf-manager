import { InMemoryUserRepository } from '../../../../users/application/use-cases/testing/in-memory-user.repository';
import { User } from '../../../../users/domain/user.entity';
import { InMemoryPasswordResetTokenStore } from './in-memory-password-reset-token-store';
import { InMemoryRefreshTokenStore } from './in-memory-refresh-token-store';

const NOW = new Date('2026-11-15T10:00:00.000Z');
const LATER = new Date('2026-11-15T10:30:00.000Z');

function build() {
  const users = new InMemoryUserRepository();
  users.seed(
    new User({
      id: 'u1',
      email: 'u1@example.com',
      passwordHash: 'old-hash',
      role: 'MANAGER',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    }),
  );
  const store = new InMemoryPasswordResetTokenStore(
    users,
    new InMemoryRefreshTokenStore(),
  );
  return { users, store };
}

const complete = (store: InMemoryPasswordResetTokenStore, tokenHash: string) =>
  store.completeReset({ tokenHash, passwordHash: 'new-hash', now: NOW });

describe('InMemoryPasswordResetTokenStore (contract parity with the Prisma adapter)', () => {
  it('rejects a duplicate token hash without invalidating the earlier tokens', async () => {
    const { store } = build();
    await store.createReplacingUnused({
      id: 'a',
      userId: 'u1',
      tokenHash: 'same',
      createdAt: NOW,
      expiresAt: LATER,
    });

    await expect(
      store.createReplacingUnused({
        id: 'b',
        userId: 'u1',
        tokenHash: 'same',
        createdAt: NOW,
        expiresAt: LATER,
      }),
    ).rejects.toThrow();

    expect(store.tokens.size).toBe(1);
    await expect(complete(store, 'same')).resolves.toEqual({ userId: 'u1' });
  });

  it('restores the link and the hash when a step of the reset fails', async () => {
    const { users, store } = build();
    await store.createReplacingUnused({
      id: 'a',
      userId: 'u1',
      tokenHash: 'h',
      createdAt: NOW,
      expiresAt: LATER,
    });
    jest
      .spyOn(users, 'updatePasswordHashById')
      .mockRejectedValueOnce(new Error('db down'));

    await expect(complete(store, 'h')).rejects.toThrow('db down');

    expect(store.tokens.get('a')?.usedAt).toBeNull();
    expect((await users.findById('u1'))?.passwordHash).toBe('old-hash');
  });
});
