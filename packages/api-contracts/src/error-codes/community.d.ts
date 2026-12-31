import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /communities: 409s of the assignment routes, plus
// COMMUNITY_HAS_ACTIVE_ELEMENTS when the delete guard refuses.
export type CommunityErrorCode =
  | 'ASSIGNMENT_ALREADY_EXISTS'
  | 'INELIGIBLE_ROLE'
  | 'TRANSACTION_CONFLICT'
  | 'COMMUNITY_HAS_ACTIVE_ELEMENTS'
  | Reuse<MalformedIdErrorCode, 'INVALID_COMMUNITY_ID' | 'INVALID_USER_ID'>;
