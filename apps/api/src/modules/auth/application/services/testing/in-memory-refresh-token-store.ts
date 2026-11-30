import type {
  FoundRefreshToken,
  NewRefreshToken,
  RefreshExchangeKind,
  RefreshTokenStore,
  StoredRefreshToken,
} from '../../ports/refresh-token-store.port';

// In-memory RefreshTokenStore for unit and e2e tests. Same contract as the
// Prisma adapter, including the atomic exchange (nothing is consumed when
// storing the successor fails). Exchanges of one token run one after the
// other (EN-136), as the adapter's row lock makes a second transaction wait
// for the first: without that, a concurrent exchange could see a claim the
// first one later undoes.
export class InMemoryRefreshTokenStore implements RefreshTokenStore {
  readonly tokens = new Map<string, StoredRefreshToken>();
  private readonly exchangesInFlight = new Map<string, Promise<void>>();

  create(token: NewRefreshToken): Promise<void> {
    this.tokens.set(token.id, {
      ...token,
      rotatedAt: null,
      graceUsedAt: null,
      revokedAt: null,
    });
    return Promise.resolve();
  }

  findByHash(tokenHash: string): Promise<FoundRefreshToken | null> {
    for (const token of this.tokens.values()) {
      if (token.tokenHash === tokenHash) {
        return Promise.resolve({
          ...token,
          familyRevoked: this.familyRevoked(token.familyId),
        });
      }
    }
    return Promise.resolve(null);
  }

  isFamilyEnded(familyId: string): Promise<boolean> {
    const exists = [...this.tokens.values()].some(
      (token) => token.familyId === familyId,
    );
    return Promise.resolve(!exists || this.familyRevoked(familyId));
  }

  private familyRevoked(familyId: string): boolean {
    return [...this.tokens.values()].some(
      (token) => token.familyId === familyId && token.revokedAt !== null,
    );
  }

  exchange(
    id: string,
    kind: RefreshExchangeKind,
    at: Date,
    successor: NewRefreshToken,
  ): Promise<boolean> {
    const previous = this.exchangesInFlight.get(id) ?? Promise.resolve();
    const run = previous.then(() => this.exchangeNow(id, kind, at, successor));
    // The queue entry never rejects: the caller handles run's failure, and
    // the next exchange of this token only waits for it to settle.
    const settled: Promise<void> = run
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        if (this.exchangesInFlight.get(id) === settled) {
          this.exchangesInFlight.delete(id);
        }
      });
    this.exchangesInFlight.set(id, settled);
    return run;
  }

  private async exchangeNow(
    id: string,
    kind: RefreshExchangeKind,
    at: Date,
    successor: NewRefreshToken,
  ): Promise<boolean> {
    const token = this.tokens.get(id);
    const field = kind === 'rotation' ? 'rotatedAt' : 'graceUsedAt';
    if (!token || token[field] !== null || token.revokedAt !== null) {
      return false;
    }
    // Claim, then undo the claim if storing the successor fails, like the
    // adapter's rolled-back transaction.
    token[field] = at;
    try {
      await this.create(successor);
    } catch (error) {
      token[field] = null;
      throw error;
    }
    return true;
  }

  revokeFamily(familyId: string, at: Date): Promise<void> {
    for (const token of this.tokens.values()) {
      if (token.familyId === familyId && token.revokedAt === null) {
        token.revokedAt = at;
      }
    }
    return Promise.resolve();
  }

  revokeAllForUser(userId: string, at: Date): Promise<void> {
    for (const token of this.tokens.values()) {
      if (token.userId === userId && token.revokedAt === null) {
        token.revokedAt = at;
      }
    }
    return Promise.resolve();
  }

  deleteExpired(now: Date): Promise<void> {
    for (const [id, token] of this.tokens) {
      if (token.familyExpiresAt < now) {
        this.tokens.delete(id);
      }
    }
    return Promise.resolve();
  }
}
