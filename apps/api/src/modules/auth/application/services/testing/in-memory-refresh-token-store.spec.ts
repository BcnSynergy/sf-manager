import type { NewRefreshToken } from '../../ports/refresh-token-store.port';
import { InMemoryRefreshTokenStore } from './in-memory-refresh-token-store';

const NOW = new Date('2026-11-01T08:00:00.000Z');
const LATER = new Date('2026-11-01T16:00:00.000Z');

function token(
  id: string,
  overrides: Partial<NewRefreshToken> = {},
): NewRefreshToken {
  return {
    id,
    tokenHash: `hash-${id}`,
    familyId: 'family-1',
    userId: 'user-1',
    createdAt: NOW,
    expiresAt: LATER,
    familyExpiresAt: LATER,
    ...overrides,
  };
}

describe('InMemoryRefreshTokenStore (contract parity with the Prisma adapter)', () => {
  it('revokes every not-yet-revoked token of a user across families, and only that user', async () => {
    const store = new InMemoryRefreshTokenStore();
    await store.create(token('ended', { familyId: 'family-0' }));
    await store.revokeFamily('family-0', NOW);
    await store.create(token('one', { familyId: 'family-1' }));
    await store.create(token('two', { familyId: 'family-2' }));
    await store.create(
      token('other', { familyId: 'family-3', userId: 'user-2' }),
    );

    await store.revokeAllForUser('user-1', LATER);

    expect(store.tokens.get('ended')?.revokedAt).toEqual(NOW);
    expect(store.tokens.get('one')?.revokedAt).toEqual(LATER);
    expect(store.tokens.get('two')?.revokedAt).toEqual(LATER);
    expect(store.tokens.get('other')?.revokedAt).toBeNull();
  });

  it('deletes only the tokens whose family expired before now, keeping one that expires exactly then', async () => {
    const store = new InMemoryRefreshTokenStore();
    const justBefore = new Date(LATER.getTime() - 1);
    await store.create(token('gone', { familyExpiresAt: justBefore }));
    await store.create(token('at-now', { familyExpiresAt: LATER }));
    // Past its own expiry, but its family is live.
    await store.create(
      token('past-own-expiry', {
        expiresAt: NOW,
        familyExpiresAt: new Date(LATER.getTime() + 1),
      }),
    );

    await store.deleteExpired(LATER);

    expect([...store.tokens.keys()]).toEqual(['at-now', 'past-own-expiry']);
  });

  // EN-136: the adapter's row lock makes a second exchange of the same token
  // wait for the first transaction.
  it('runs exchanges of one token one after the other: when the first fails to store its successor, the second wins the rotation, not the grace', async () => {
    const store = new InMemoryRefreshTokenStore();
    await store.create(token('t1'));
    // The first successor insert fails after a tick; later ones call
    // through to the real store.
    jest.spyOn(store, 'create').mockImplementationOnce(async () => {
      await Promise.resolve();
      throw new Error('insert failed');
    });

    const [first, second] = await Promise.allSettled([
      store.exchange('t1', 'rotation', NOW, token('s1')),
      store.exchange('t1', 'rotation', NOW, token('s2')),
    ]);

    expect(first.status).toBe('rejected');
    expect(second).toEqual({ status: 'fulfilled', value: true });
    const consumed = store.tokens.get('t1');
    expect(consumed?.rotatedAt).toEqual(NOW);
    expect(consumed?.graceUsedAt).toBeNull();
    expect(store.tokens.has('s2')).toBe(true);
  });
});
