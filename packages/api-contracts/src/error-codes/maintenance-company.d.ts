import type { MalformedIdErrorCode } from './malformed-id';

// /maintenance-companies: the two 409 causes. No TRANSACTION_CONFLICT: this
// module runs no transaction that can report one.
export type MaintenanceCompanyErrorCode =
  | 'TAX_ID_ALREADY_IN_USE'
  | 'MAINTENANCE_COMPANY_HAS_ACTIVE_USERS'
  | Extract<MalformedIdErrorCode, 'INVALID_COMPANY_ID'>;
