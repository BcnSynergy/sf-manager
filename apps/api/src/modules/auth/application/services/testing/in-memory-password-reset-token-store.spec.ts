import { InMemoryUserRepository } from '../../../../users/application/use-cases/testing/in-memory-user.repository';
import { User } from '../../../../users/domain/user.entity';
import { InMemoryPasswordResetTokenStore } from './in-memory-password-reset-token-store';
import { InMemoryRefreshTokenStore } from './in-memory-refresh-token-store';

const NOW = new Date('2026-11-15T10:00:00.000Z');
const LATER = new Date('2026-11-15T10:30:00.000Z');

function build() {
  const users = new InMemoryUserRepository();
  for (const id of ['u1', 'u2']) {
    users.seed(
      new User({
        fullName: 'Test User',
        id,
        email: `${id}@example.com`,
        passwordHash: 'old-hash',
        role: 'MANAGER',
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
      }),
    );
  }
  const sessions = new InMemoryRefreshTokenStore();
  const store = new InMemoryPasswordResetTokenStore(users, sessions);
  return { users, sessions, store };
}

const complete = (
  store: InMemoryPasswordResetTokenStore,
  tokenHash: string,
  now = NOW,
) => store.completeReset({ tokenHash, passwordHash: 'new-hash', now });

const link = (id: string, userId = 'u1', expiresAt = LATER) => ({
  id,
  userId,
  tokenHash: `hash-${id}`,
  createdAt: NOW,
  expiresAt,
});

async function openSession(
  sessions: InMemoryRefreshTokenStore,
  userId: string,
): Promise<void> {
  await sessions.create({
    id: `session-${userId}`,
    tokenHash: `session-hash-${userId}`,
    familyId: `family-${userId}`,
    userId,
    createdAt: NOW,
    expiresAt: LATER,
    familyExpiresAt: LATER,
  });
}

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

  it("completes a reset once: the link is spent, the hash replaced and only the user's sessions revoked", async () => {
    const { users, sessions, store } = build();
    await store.createReplacingUnused(link('a'));
    await openSession(sessions, 'u1');
    await openSession(sessions, 'u2');

    await expect(complete(store, 'hash-a')).resolves.toEqual({ userId: 'u1' });

    expect(store.tokens.get('a')?.usedAt).toEqual(NOW);
    expect(users.storedUser('u1')?.passwordHash).toBe('new-hash');
    expect(users.storedUser('u2')?.passwordHash).toBe('old-hash');
    expect(sessions.tokens.get('session-u1')?.revokedAt).toEqual(NOW);
    expect(sessions.tokens.get('session-u2')?.revokedAt).toBeNull();
    await expect(complete(store, 'hash-a')).resolves.toBeNull();
  });

  it('lets exactly one of two concurrent completions win', async () => {
    const { store } = build();
    await store.createReplacingUnused(link('a'));

    const results = await Promise.all([
      complete(store, 'hash-a'),
      complete(store, 'hash-a'),
    ]);

    expect(results.filter((r) => r !== null)).toEqual([{ userId: 'u1' }]);
  });

  it('refuses an unknown hash and an expired token (the expiry instant itself is expired), changing nothing', async () => {
    const { users, sessions, store } = build();
    await store.createReplacingUnused(link('a'));
    await openSession(sessions, 'u1');

    await expect(complete(store, 'unknown')).resolves.toBeNull();
    await expect(complete(store, 'hash-a', LATER)).resolves.toBeNull();

    expect(store.tokens.get('a')?.usedAt).toBeNull();
    expect(users.storedUser('u1')?.passwordHash).toBe('old-hash');
    expect(sessions.tokens.get('session-u1')?.revokedAt).toBeNull();
  });

  it('spends the link of a soft-deleted user without changing the hash or the sessions', async () => {
    const { users, sessions, store } = build();
    await store.createReplacingUnused(link('a'));
    await openSession(sessions, 'u1');
    await users.softDeleteById('u1');

    await expect(complete(store, 'hash-a')).resolves.toBeNull();

    expect(store.tokens.get('a')?.usedAt).toEqual(NOW);
    expect(users.storedUser('u1')?.passwordHash).toBe('old-hash');
    expect(sessions.tokens.get('session-u1')?.revokedAt).toBeNull();
  });

  it('deletes the tokens past their expiry, the expiry instant included', async () => {
    const { store } = build();
    const justAfter = new Date(NOW.getTime() + 1);
    await store.createReplacingUnused(link('at-now', 'u1', NOW));
    await store.createReplacingUnused(link('live', 'u2', justAfter));

    await store.deleteExpired(NOW);

    expect([...store.tokens.keys()]).toEqual(['live']);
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
