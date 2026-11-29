import type { UserRepository } from '../../../../users/application/ports/user.repository.port';
import type {
  CompleteResetInput,
  NewPasswordResetToken,
  PasswordResetTokenStore,
} from '../../ports/password-reset-token-store.port';
import type { RefreshTokenStore } from '../../ports/refresh-token-store.port';

export interface StoredPasswordResetToken extends NewPasswordResetToken {
  usedAt: Date | null;
}

// In-memory PasswordResetTokenStore for unit and e2e tests. Same contract as
// the Prisma adapter: completeReset claims the token synchronously, so two
// concurrent calls cannot both win. It works through the given user and
// refresh-token fakes. On a failed step it restores the token and the
// password hash, but not sessions already revoked: only the Prisma adapter's
// transaction undoes everything (its integration spec proves it).
export class InMemoryPasswordResetTokenStore implements PasswordResetTokenStore {
  readonly tokens = new Map<string, StoredPasswordResetToken>();

  constructor(
    private readonly users: UserRepository,
    private readonly sessions: RefreshTokenStore,
  ) {}

  createReplacingUnused(token: NewPasswordResetToken): Promise<void> {
    // Like the unique index on tokenHash: refuse before invalidating anything.
    for (const existing of this.tokens.values()) {
      if (existing.tokenHash === token.tokenHash) {
        return Promise.reject(new Error('Duplicate password reset token hash'));
      }
    }
    for (const existing of this.tokens.values()) {
      if (existing.userId === token.userId && existing.usedAt === null) {
        existing.usedAt = token.createdAt;
      }
    }
    this.tokens.set(token.id, { ...token, usedAt: null });
    return Promise.resolve();
  }

  async completeReset({
    tokenHash,
    passwordHash,
    now,
  }: CompleteResetInput): Promise<{ userId: string } | null> {
    const token = [...this.tokens.values()].find(
      (t) =>
        t.tokenHash === tokenHash && t.usedAt === null && t.expiresAt > now,
    );
    if (!token) {
      return null;
    }
    token.usedAt = now;
    try {
      const user = await this.users.findById(token.userId);
      if (!user) {
        // Like the adapter: a soft-deleted user's link is spent, nothing else
        // changes.
        return null;
      }
      try {
        await this.users.updatePasswordHashById(user.id, passwordHash);
        await this.sessions.revokeAllForUser(user.id, now);
      } catch (error) {
        await this.users.updatePasswordHashById(user.id, user.passwordHash);
        throw error;
      }
      return { userId: user.id };
    } catch (error) {
      token.usedAt = null;
      throw error;
    }
  }

  deleteExpired(now: Date): Promise<void> {
    for (const [id, token] of this.tokens) {
      if (token.expiresAt <= now) {
        this.tokens.delete(id);
      }
    }
    return Promise.resolve();
  }
}
