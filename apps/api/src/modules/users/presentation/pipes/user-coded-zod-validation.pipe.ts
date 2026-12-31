import { HttpStatus, type PipeTransform } from '@nestjs/common';
import type { ZodIssue, ZodType } from 'zod';
import { buildCodedError } from '../../../../shared/presentation/http/coded-error';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zod-validation.pipe';
import type { UserErrorCode } from '@sf-manager/api-contracts';

// The codes packages/validation may tag an issue with. It writes them as plain
// strings, because it must not import the HTTP contract (ADR-019), so they are
// checked here: a name outside the contract does not compile, and an unknown
// tag gets the generic 400.
const TAGGED_USER_CODES = {
  MAINTENANCE_COMPANY_REQUIRED: true,
  MAINTENANCE_COMPANY_NOT_ALLOWED: true,
  MANAGER_CAPABILITIES_NOT_ALLOWED: true,
} as const satisfies Partial<Record<UserErrorCode, true>>;

type TaggedUserIssue = Extract<ZodIssue, { code: 'custom' }> & {
  params: { userErrorCode: keyof typeof TAGGED_USER_CODES };
};

function isTaggedUserIssue(issue: ZodIssue): issue is TaggedUserIssue {
  if (issue.code !== 'custom') {
    return false;
  }
  const tag: unknown = issue.params?.userErrorCode;
  return typeof tag === 'string' && Object.hasOwn(TAGGED_USER_CODES, tag);
}

// users-module-local (not shared-pipe knowledge, per this repo's Clean
// Architecture boundaries): Nest resolves a @Body() pipe during parameter
// binding, BEFORE UsersController's method body runs — so a plain
// ZodValidationPipe rejection never reaches the controller's own try/catch
// (and therefore never reaches mapMaintenanceCompanyError, which is what
// normally attaches `code: MAINTENANCE_COMPANY_REQUIRED`/
// `MAINTENANCE_COMPANY_NOT_ALLOWED`). This subclass closes that gap for the
// payload-decidable shapes (REQUIRED on create, NOT_ALLOWED on
// create/update for maintenanceCompanyId; and NOT_ALLOWED for
// managerCapabilities, review-history-manager-capability/design.md
// Decision 6 — its second consumer) by recognizing the schema's own
// `params.userErrorCode` tag (renamed from `maintenanceCompanyCode` now
// that a second consumer shares the mechanism — createMaintenanceCompanyRefinement
// / applyMaintenanceCompanyNotAllowedRefinement / applyManagerCapabilitiesNotAllowedRefinement
// in packages/validation/src/users/{create-user,manager-capability}.schema.ts)
// — not by string-matching the Zod issue's `message` — and raising the
// same `{statusCode, error, message, code}` shape buildCodedError already
// produces for the resulting-state-checked cases. Any other schema failure
// (or a schema failure that isn't tagged) falls through unchanged to
// ZodValidationPipe's generic BadRequestException. See
// openspec/changes/maintenance-company/tasks.md's 13.1 finding.
//
// Renamed from MaintenanceCompanyZodValidationPipe
// (review-history-manager-capability/design.md Decision 6, "one small
// generalization, flagged rather than smuggled") — same folder, same
// behaviour, now with a name that doesn't lie about having a second
// consumer.
export class UserCodedZodValidationPipe
  extends ZodValidationPipe
  implements PipeTransform
{
  constructor(schema: ZodType) {
    super(schema);
  }

  override transform(value: unknown) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const taggedIssue = result.error.issues.find(isTaggedUserIssue);
      if (taggedIssue) {
        throw buildCodedError(
          HttpStatus.BAD_REQUEST,
          taggedIssue.message,
          taggedIssue.params.userErrorCode,
        );
      }
    }
    return super.transform(value);
  }
}
