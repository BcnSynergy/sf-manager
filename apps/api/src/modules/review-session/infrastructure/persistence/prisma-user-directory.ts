import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { UserDirectory } from '../../application/ports/user-directory.port';

// Prisma adapter for the UserDirectory port (design.md Decision 5), owned
// entirely by `review-session` — reads `PrismaService` directly (mirroring
// `PrismaMaintenanceCompanyLookup`), never through the `users` module's own
// repository. This is a data-fact lookup, not an authorization port: no
// role dispatch, no fail-closed default.
//
// Phase 1 implemented `findMaintenanceCompanyId` (the write-path half,
// Decision 1). Phase 3 (this) adds `findEmailsByIds` (the read-path half,
// deliberately soft-delete-inclusive, Decision 5).
@Injectable()
export class PrismaUserDirectory implements UserDirectory {
  constructor(private readonly prisma: PrismaService) {}

  // Deliberately NOT filtered by `deletedAt` — this reads the performer's
  // CURRENT company at the moment a session is opened, and only an
  // authenticated, non-soft-deleted actor ever reaches this call in
  // practice (AuthenticatedGuard). Role-agnostic: every role's
  // `maintenanceCompanyId` is read the same way, and whether it grants
  // anything is decided elsewhere (Decision 1's "data fact, not a grant").
  async findMaintenanceCompanyId(userId: string): Promise<string | null> {
    const record = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { maintenanceCompanyId: true },
    });

    return record?.maintenanceCompanyId ?? null;
  }

  // Deliberately NOT filtered by `deletedAt`, like the other lookups here.
  async findFullNameById(userId: string): Promise<string | null> {
    const record = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { fullName: true },
    });

    return record?.fullName ?? null;
  }

  // design.md Decision 5/8: ONE batched query for the whole distinct id
  // set, not N. Deliberately NOT filtered by `deletedAt` — this is the
  // module's first deliberate bypass of ADR-010's default soft-delete
  // filter, because a manager's whole purpose is reading sessions
  // performed by technicians who have since left. An id with no matching
  // row is simply absent from the returned map.
  async findEmailsByIds(
    userIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (userIds.length === 0) {
      return new Map();
    }

    const records = await this.prisma.user.findMany({
      where: { id: { in: [...userIds] } },
      select: { id: true, email: true },
    });

    return new Map(records.map((record) => [record.id, record.email]));
  }
}
