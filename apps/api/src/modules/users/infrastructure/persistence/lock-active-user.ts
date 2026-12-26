import { Prisma } from '@prisma/client';
import { UserNotActiveError } from '../../domain/errors/user-not-active.error';

// Call it first in a transaction that stores data for a user, so the data
// cannot appear after an erasure (TD-63), when nothing would delete it. The
// lock makes a deactivation or erasure wait for this transaction; if either
// commits first, the row no longer matches and this throws.
export async function lockActiveUser(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<unknown[]>(
    Prisma.sql`SELECT 1 FROM "User" WHERE "id" = ${userId}::uuid AND "deletedAt" IS NULL FOR SHARE`,
  );
  if (rows.length === 0) {
    throw new UserNotActiveError();
  }
}
