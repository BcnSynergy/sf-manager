import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@sf-manager/api-contracts';

// design.md Decision 1 (Open Question 5 resolution): the n=3 rule-of-three
// trigger — pre-designed by community-minimal-ui design.md Decision 1 so it
// would not be re-litigated at this consumer — fires on the ENVELOPE
// BUILDER only: the `{statusCode, error, message, code}` shape. The codes
// themselves live in @sf-manager/api-contracts, shared with the web (TD-71),
// and no other value compiles here.
//
// `buildCodedError` constructs a plain `HttpException` directly (not a
// status-specific subclass like ConflictException/BadRequestException), so
// the response body is stored verbatim by Nest's base HttpException
// constructor — it is never re-derived through
// `HttpException.createBody(...)`'s subclass-only default-message behavior.
// That is what makes the shape byte-identical across every status code this
// helper is asked to build, including the previously-unverified 400 case
// (see coded-error.spec.ts, and design.md's Open Questions last item).
//
// inspectable-elements/design.md Decision 7: NOT_FOUND is additive — the
// two 404s on `.../inspectable-elements/:elementId` (COMMUNITY_NOT_FOUND vs
// INSPECTABLE_ELEMENT_NOT_FOUND) are the first status in this codebase with
// more than one reachable cause on the same call, which is exactly the
// coded-error convention's earning test. Zero behaviour change for existing
// BAD_REQUEST/CONFLICT callers.
//
// review-session/design.md Decision 4: FORBIDDEN is additive too —
// `POST /review-sessions`'s 403 COMMUNITY_NOT_IN_SCOPE is the first
// machine-readable code needed on a 403 response (every prior 403 in this
// codebase is the bare PermissionsGuard rejection with no body beyond the
// default Nest shape).
// EN-164: PAYLOAD_TOO_LARGE is additive too — REVIEW_PHOTO_TOO_LARGE is the
// first 413 that carries a machine-readable code.
type CodedErrorStatus =
  | HttpStatus.BAD_REQUEST
  | HttpStatus.CONFLICT
  | HttpStatus.NOT_FOUND
  | HttpStatus.FORBIDDEN
  | HttpStatus.PAYLOAD_TOO_LARGE;

const STATUS_TEXT: Record<CodedErrorStatus, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'Payload Too Large',
};

// review-session/design.md Decision 2: the 4th, optional `extra` parameter
// lets a single call site (409 UNREVIEWED_ELEMENTS_WITHOUT_REASON) carry more
// than {message, code} — the offending element codes — without widening every
// other coded error's shape. Omitted entirely by every existing caller, so
// the base {statusCode, error, message, code} shape stays byte-identical.
export function buildCodedError<TCode extends ApiErrorCode>(
  status: CodedErrorStatus,
  message: string,
  code: TCode,
  extra?: Record<string, unknown>,
): HttpException {
  return new HttpException(
    {
      statusCode: status,
      error: STATUS_TEXT[status],
      message,
      code,
      ...extra,
    },
    status,
  );
}
