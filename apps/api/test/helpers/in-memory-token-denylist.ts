import type { TokenDenylist } from '../../src/modules/auth/application/ports/token-denylist.port';

// EN-138: the access-token denylist the refresh e2e suites share, so their
// copies cannot drift. It records revoked jtis in memory (PrismaService is
// mocked in these suites).
export class InMemoryTokenDenylist implements TokenDenylist {
  private readonly revokedJtis = new Set<string>();

  isRevoked(jti: string): Promise<boolean> {
    return Promise.resolve(this.revokedJtis.has(jti));
  }

  revoke(jti: string): Promise<void> {
    this.revokedJtis.add(jti);
    return Promise.resolve();
  }

  deleteExpired(): Promise<void> {
    return Promise.resolve();
  }
}
