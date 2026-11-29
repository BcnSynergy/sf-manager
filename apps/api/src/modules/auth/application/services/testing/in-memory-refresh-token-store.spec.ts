import type { NewRefreshToken } from '../../ports/refresh-token-store.port';
import { InMemoryRefreshTokenStore } from './in-memory-refresh-token-store';

const NOW = new Date('2026-11-01T08:00:00.000Z');
const LATER = new Date('2026-11-01T16:00:00.000Z');

function token(id: string): NewRefreshToken {
  return {
    id,
    tokenHash: `hash-${id}`,
    familyId: 'family-1',
    userId: 'user-1',
    createdAt: NOW,
    expiresAt: LATER,
    familyExpiresAt: LATER,
  };
}

// EN-136: contract parity with the Prisma adapter, whose row lock makes a
// second exchange of the same token wait for the first transaction.
describe('InMemoryRefreshTokenStore (contract parity with the Prisma adapter)', () => {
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
