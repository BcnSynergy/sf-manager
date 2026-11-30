import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import type {
  CompleteResetInput,
  NewPasswordResetToken,
  PasswordResetTokenStore,
} from '../../application/ports/password-reset-token-store.port';
import { revokeAllRefreshTokensForUser } from './prisma-refresh-token-store.adapter';

// Prisma adapter for the PasswordResetTokenStore port (password-reset S4,
// ADR-013).
@Injectable()
export class PrismaPasswordResetTokenStore implements PasswordResetTokenStore {
  constructor(private readonly prisma: PrismaService) {}

  // The invalidation and the insert share a transaction: a failed insert
  // leaves the user's earlier link usable. The user's row is locked first,
  // so two concurrent requests for one user run one after the other (at READ
  // COMMITTED both would otherwise invalidate the same old rows and each
  // insert, leaving two usable tokens). FOR NO KEY UPDATE conflicts with
  // itself, so it serializes them, and completeReset too, but it does not
  // block the FK checks of refresh-token inserts at login (EN-198).
  async createReplacingUnused(token: NewPasswordResetToken): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${token.userId}::uuid FOR NO KEY UPDATE`;
      await tx.passwordResetToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: token.createdAt },
      });
      await tx.passwordResetToken.create({ data: token });
    });
  }

  // EN-196: one transaction, so a failure in any step rolls back the others
  // and the link stays usable. The user's row is locked first, the same
  // order as createReplacingUnused: the opposite order (token row, then user
  // row) deadlocks against a concurrent request for a new link. Both use the
  // same lock mode (see createReplacingUnused). The
  // conditional UPDATE then consumes the token: Postgres row locking lets
  // exactly one of two concurrent calls see usedAt null, so the second
  // matches no row. The hash update skips a soft-deleted user (ADR-010
  // default filter, as in PrismaUserRepository); that link is then spent with
  // nothing else changed. The revocation runs last, so it also catches
  // sessions committed while the transaction ran.
  async completeReset({
    tokenHash,
    passwordHash,
    now,
  }: CompleteResetInput): Promise<{ userId: string } | null> {
    return this.prisma.$transaction(async (tx) => {
      const token = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
      });
      if (!token) {
        return null;
      }
      const { userId } = token;
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      const { count } = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (count !== 1) {
        return null;
      }
      const updated = await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: { passwordHash },
      });
      if (updated.count !== 1) {
        return null;
      }
      await revokeAllRefreshTokensForUser(tx, userId, now);
      return { userId };
    });
  }

  async deleteExpired(now: Date): Promise<void> {
    await this.prisma.passwordResetToken.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }
}
