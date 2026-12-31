import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /users: 409s, plus 400s for the MAINTENANCE_COMPANY_* codes (a role and
// company that do not go together, not a state conflict) and for
// MANAGER_CAPABILITIES_NOT_ALLOWED (capabilities on a role other than MANAGER).
export type UserErrorCode =
  | 'EMAIL_ALREADY_IN_USE'
  | 'LAST_SYSTEM_ADMIN'
  | 'TRANSACTION_CONFLICT'
  | 'MAINTENANCE_COMPANY_REQUIRED'
  | 'MAINTENANCE_COMPANY_NOT_ALLOWED'
  | 'MAINTENANCE_COMPANY_NOT_FOUND'
  | 'MANAGER_CAPABILITIES_NOT_ALLOWED'
  | Reuse<MalformedIdErrorCode, 'INVALID_USER_ID'>;
