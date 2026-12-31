import type { CommunityErrorCode, MalformedIdErrorCode } from '@sf-manager/api-contracts';
import type { ApiError } from '../api/client';
import type { MessageKey } from '../i18n/message-key';

// A malformed id gets no message of its own: it falls back to the generic 400
// message below. Any other new API code fails to compile until it has one.
type MappedErrorCode = Exclude<CommunityErrorCode, MalformedIdErrorCode>;

// Maps a caught ApiError{status,code} to an i18n key — mirrors
// users/error-messages.ts's contract exactly (spec "No Server-Message
// String Coupling"). This function reads only `status` and `code`; it MUST
// NEVER read `.message` — the server's `message` field is English prose for
// logs/Swagger, not for UI selection.
//
// INELIGIBLE_ROLE maps to a generic, section-agnostic key here.
// AssignmentSection.tsx (Phase 3, design.md Interfaces/Contracts
// `AssignmentSectionProps.keys.ineligible`) supplies the section-specific
// copy (representative vs technician) for that one cause — this map's
// `INELIGIBLE_ROLE` entry is the fallback, not necessarily the final
// rendered copy.
const CODE_MESSAGE_KEYS: Record<MappedErrorCode, MessageKey> = {
  ASSIGNMENT_ALREADY_EXISTS: 'community.error.assignmentExists',
  INELIGIBLE_ROLE: 'community.error.ineligibleRole',
  TRANSACTION_CONFLICT: 'community.error.tryAgain',
  COMMUNITY_HAS_ACTIVE_ELEMENTS: 'community.error.hasActiveElements',
};

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

const NETWORK_ERROR_KEY = 'common.error.network';

export function mapApiErrorToMessageKey(error: ApiError): MessageKey {
  if (error.code !== undefined && error.code in CODE_MESSAGE_KEYS) {
    return CODE_MESSAGE_KEYS[error.code as MappedErrorCode];
  }

  switch (error.status) {
    case HTTP_BAD_REQUEST:
      return 'community.error.validationFailed';
    case HTTP_NOT_FOUND:
      // Generic Not-Found Handling on Assignment Actions (spec): one
      // message covers unknown community, unknown/ineligible userId, and a
      // stale assignment reference — no cause-specific distinction is
      // attempted.
      return 'community.error.assignmentTargetNotFound';
    default:
      // Covers status 0 (network/parse failure per client.ts) and any
      // other unrecognized status/code combination — fail safe to a
      // generic message rather than guessing a specific one.
      return NETWORK_ERROR_KEY;
  }
}

// EN-63, EN-298: for actions on the community itself (create, edit,
// soft-delete). No user is involved, so a 404 means only that the community is
// gone and a 400 that its details were refused; each gets its own message.
// Every other failure keeps the shared mapping.
export function mapCommunityActionErrorToMessageKey(error: ApiError): MessageKey {
  switch (error.status) {
    case HTTP_NOT_FOUND:
      return 'community.error.notFound';
    case HTTP_BAD_REQUEST:
      return 'community.error.invalidDetails';
    default:
      return mapApiErrorToMessageKey(error);
  }
}
