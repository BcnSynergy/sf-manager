import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { discardDraftInTransaction } from '../../../review-session/infrastructure/persistence/prisma-review-photo.repository';
import type { UserDataEraser } from '../../application/ports/user-data-eraser.port';

const ERASED_FULL_NAME = 'Erased user';

// One transaction across the tables of several modules, so an erasure never
// stops halfway. The conditional UPDATE runs first: it locks the user's row,
// so a concurrent erasure waits and then matches no row, and it is the same
// lock order as PrismaPasswordResetTokenStore (user row, then token rows).
@Injectable()
export class PrismaUserDataEraser implements UserDataEraser {
  constructor(private readonly prisma: PrismaService) {}

  async erase(userId: string, at: Date): Promise<string[] | null> {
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
