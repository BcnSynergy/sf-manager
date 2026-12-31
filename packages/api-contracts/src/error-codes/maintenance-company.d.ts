import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /maintenance-companies: the two 409 causes. No TRANSACTION_CONFLICT: this
// module runs no transaction that can report one.
export type MaintenanceCompanyErrorCode =
  | 'TAX_ID_ALREADY_IN_USE'
  | 'MAINTENANCE_COMPANY_HAS_ACTIVE_USERS'
  | Reuse<MalformedIdErrorCode, 'INVALID_COMPANY_ID'>;
