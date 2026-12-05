import { User as PrismaUser, Prisma } from '@prisma/client';
import { User } from '../../domain/user.entity';

// ADR-013: dedicated mapper between Prisma's row-shaped query result and the
// hand-written domain entity — no ad hoc inline mapping scattered across
// PrismaUserRepository.
export class UserMapper {
  static toDomain(record: PrismaUser): User {
    return new User({
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      passwordHash: record.passwordHash,
      // Prisma's `$Enums.Role` is a string-literal union with the same
      // values as the hand-written domain `Role` (design.md Decision 4) —
      // structurally assignable with no cast.
      role: record.role,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      deletedAt: record.deletedAt,
      maintenanceCompanyId: record.maintenanceCompanyId,
      // review-history-manager-capability/design.md Decision 1: Prisma's
      // generated `$Enums.ManagerCapability[]` is structurally assignable to
      // the hand-written domain `ManagerCapability[]` — no cast needed.
      managerCapabilities: record.managerCapabilities,
    });
  }

  // Shared create/update payload shape. PrismaUserRepository.save() omits
  // `id` from the UPDATE branch of its upsert (design.md Interfaces/
  // Contracts) so the existing row's identity is preserved — this mapper
  // always includes `id`; excluding it for the update path is the
  // repository's responsibility, not the mapper's.
  static toPersistence(user: User): Prisma.UserCreateInput {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      passwordHash: user.passwordHash,
      role: user.role,
      deletedAt: user.deletedAt,
      maintenanceCompanyId: user.maintenanceCompanyId,
      // PR 1/4 review fix (round 2): `user.managerCapabilities` is now typed
      // `readonly ManagerCapability[]` (user.entity.ts) — Prisma's generated
      // `UserCreateInput.managerCapabilities` wants a plain mutable
      // `ManagerCapability[]`, so this spreads into a fresh array at the
      // serialization boundary. That's a copy, not a leak — the entity's
      // own array is never handed out.
      managerCapabilities: [...user.managerCapabilities],
    };
  }
}
