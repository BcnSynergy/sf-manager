import { z } from 'zod';
import { fullNameSchema } from './full-name.schema';
import { passwordSchema } from './password.schema';

// authorization spec ("Role Enum Declaration") + design.md Decision 5: all 5
// declared roles are assignable at creation even though only SYSTEM_ADMIN is
// operational in this slice — enforcing "operational" is the
// RolePermissionChecker's job (auth/infrastructure/authorization), not this
// schema's. Exported so update-user.schema.ts shares the same rule instead
// of duplicating the literal list (ADR-015).
export const roleSchema = z.enum([
  'SYSTEM_ADMIN',
  'MANAGER',
  'MAINTENANCE_COMPANY_MANAGER',
  'MAINTENANCE_TECHNICIAN',
  'COMMUNITY_REPRESENTATIVE',
]);

// Single source of truth for the Role type across every client of this
// package (ADR-015). apps/web imports this type-only — it never imports
// zod directly, keeping the runtime dependency confined to this package.
export type Role = z.infer<typeof roleSchema>;

// maintenance-company design.md Decision 5 / Interfaces: the same predicate
// drives this schema's `.superRefine`, the domain policy
// (users/domain/maintenance-company-assignment.policy.ts), and the web
// form's show/hide of the company selector (Phase 11). Exported so every
// consumer shares one source of truth for "which roles need a company"
// instead of re-deriving the role list (ADR-015).
export const MAINTENANCE_ROLES = [
  'MAINTENANCE_COMPANY_MANAGER',
  'MAINTENANCE_TECHNICIAN',
] as const satisfies readonly Role[];

export function isMaintenanceRole(role: Role): boolean {
  return (MAINTENANCE_ROLES as readonly string[]).includes(role);
}

// Shared by createUserSchema and updateUserSchema's `.superRefine`
// (update-user.schema.ts) — the NOT_ALLOWED direction of the
// "maintenanceCompanyId required iff role is maintenance-side, forbidden
// otherwise" rule is the ONLY direction fully decidable from a payload
// alone, on both POST (full replacement) and PATCH (partial — see
// update-user.schema.ts's header comment for why REQUIRED can't be judged
// there). One source of truth for this half of the rule instead of
// duplicating the issue shape/message across both schema files.
export function applyMaintenanceCompanyNotAllowedRefinement(
  role: Role,
  maintenanceCompanyId: string | undefined,
  ctx: z.RefinementCtx,
): void {
  if (!isMaintenanceRole(role) && maintenanceCompanyId !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['maintenanceCompanyId'],
      message: `Role "${role}" does not accept a maintenanceCompanyId`,
      // apps/api's UserCodedZodValidationPipe (renamed from
      // MaintenanceCompanyZodValidationPipe, review-history-manager-capability/
      // design.md Decision 6 — the mechanism now has a second consumer,
      // managerCapabilitySchema's refinement below) reads this tag to
      // attach the machine-readable `code` before Nest's parameter-binding
      // pipe stage rejects the request — the controller's own try/catch
      // (and mapMaintenanceCompanyError) never runs for schema-level
      // rejections (openspec/changes/maintenance-company/tasks.md 13.1).
      params: { userErrorCode: 'MAINTENANCE_COMPANY_NOT_ALLOWED' },
    });
  }
}

// createUserSchema-only: on creation there is no existing state to inherit
// from, so BOTH directions of the rule are fully decidable from the payload
// alone — unlike updateUserSchema, which only ever calls the NOT_ALLOWED
// half above (see update-user.schema.ts's header comment).
export function applyMaintenanceCompanyRefinement(
  role: Role,
  maintenanceCompanyId: string | undefined,
  ctx: z.RefinementCtx,
): void {
  if (isMaintenanceRole(role) && maintenanceCompanyId === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['maintenanceCompanyId'],
      message: `Role "${role}" requires a maintenanceCompanyId`,
      // See applyMaintenanceCompanyNotAllowedRefinement's addIssue above for
      // why this tag exists.
      params: { userErrorCode: 'MAINTENANCE_COMPANY_REQUIRED' },
    });
  }
  applyMaintenanceCompanyNotAllowedRefinement(role, maintenanceCompanyId, ctx);
}

// design.md Interfaces/Contracts (POST /users). Trim/lowercase before the
// email-format check, mirroring loginRequestSchema. `password` reuses the
// same passwordSchema imported by users/domain/password.ts's PlainPassword
// VO (design.md Decision 6) — one source of truth, both layers validate it.
//
// maintenance-company design.md Decision 5, shapes 1 & 2 — user-management
// spec.md "Create User": `maintenanceCompanyId` is required iff the role is
// maintenance-side, and forbidden otherwise. This is the primary gate for
// the HTTP path (ZodValidationPipe) and the web form; the domain policy
// (assertCompanyMatchesRole) is the backstop for writers that bypass this
// pipe (e.g. `prisma/seed.ts`).
export const createUserSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email()),
    fullName: fullNameSchema,
    password: passwordSchema,
    role: roleSchema,
    maintenanceCompanyId: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    applyMaintenanceCompanyRefinement(data.role, data.maintenanceCompanyId, ctx);
  });

export type CreateUserRequest = z.infer<typeof createUserSchema>;
