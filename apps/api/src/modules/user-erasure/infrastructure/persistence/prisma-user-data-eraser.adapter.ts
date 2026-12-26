import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { discardDraftInTransaction } from '../../../review-session/infrastructure/persistence/prisma-review-photo.repository';
import { TransactionConflictError } from '../../../users/domain/errors/transaction-conflict.error';
import type { UserDataEraser } from '../../application/ports/user-data-eraser.port';

const ERASED_FULL_NAME = 'Erased user';
// Prisma's code for a transaction Postgres aborted, a deadlock included.
const TRANSACTION_ABORTED = 'P2034';

// One transaction across the tables of several modules, so an erasure never
// stops halfway. The conditional UPDATE runs first: it locks the user's row,
// so a concurrent erasure waits and then matches no row, and a signature or
// draft still being stored (lockActiveUser) either commits before and is
// deleted here, or is refused. PrismaPasswordResetTokenStore locks in the same
// order (user row, then token rows). A token refresh locks its token first, so
// the two can deadlock: Postgres aborts one, and an aborted erasure changes
// nothing and can be repeated.
@Injectable()
export class PrismaUserDataEraser implements UserDataEraser {
  constructor(private readonly prisma: PrismaService) {}

  async erase(userId: string, at: Date): Promise<string[] | null> {
    try {
      return await this.eraseInTransaction(userId, at);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === TRANSACTION_ABORTED
      ) {
        throw new TransactionConflictError();
      }
      throw error;
    }
  }

  private eraseInTransaction(
    userId: string,
    at: Date,
  ): Promise<string[] | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: userId, deletedAt: { not: null }, erasedAt: null },
        data: {
          // Unique per user, because the column is; `.invalid` never
          // resolves (RFC 2606).
          email: `erased-${userId}@erased.invalid`,
          fullName: ERASED_FULL_NAME,
          // Not an argon2 hash, so no password matches it.
          passwordHash: '',
          erasedAt: at,
        },
      });
      if (count === 0) {
        return null;
      }

      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });

      const signatures = await tx.reviewerSignature.findMany({
        where: { userId },
        select: { storageKey: true },
      });
      await tx.reviewerSignature.deleteMany({ where: { userId } });
      const fileKeys = signatures.map((signature) => signature.storageKey);

      const drafts = await tx.reviewSession.findMany({
        where: { performedById: userId, status: 'draft' },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      for (const { id } of drafts) {
        // A draft that was completed or discarded meanwhile is left alone.
        const result = await discardDraftInTransaction(tx, id);
        if (result.outcome === 'discarded') {
          fileKeys.push(...result.storageKeys);
        }
      }
      return fileKeys;
    });
  }
}
