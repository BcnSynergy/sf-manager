import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /review-sessions and the review history: 400, 403, 404 and 409 causes.
export type ReviewSessionErrorCode =
  | 'COMMUNITY_NOT_IN_SCOPE'
  | 'ACTIVE_TEMPLATE_NOT_FOUND'
  | 'ANNUAL_REVIEW_NOT_ALLOWED'
  | 'NO_ACTIVE_ELEMENTS'
  | 'OPEN_DRAFT_ALREADY_EXISTS'
  | 'REVIEW_SESSION_NOT_FOUND'
  | 'REVIEW_SESSION_NOT_EDITABLE'
  | 'ELEMENT_NOT_FOUND'
  | 'ANSWERS_DO_NOT_MATCH_TEMPLATE'
  | 'MISSING_OBSERVATIONS'
  | 'MISSING_ANSWERS'
  | 'UNREVIEWED_ELEMENTS_WITHOUT_REASON'
  | 'SIGNATURE_REQUIRED'
  | Reuse<
      MalformedIdErrorCode,
      'INVALID_SESSION_ID' | 'INVALID_ELEMENT_ID' | 'INVALID_COMMUNITY_ID'
    >;

// The photo routes of a review session. They can also answer with the
// ReviewSessionErrorCode of the session itself.
export type ReviewPhotoErrorCode =
  | 'REVIEW_PHOTO_FILE_MISSING'
  | 'REVIEW_PHOTO_UNSUPPORTED_FORMAT'
  | 'REVIEW_PHOTO_UPLOAD_INVALID'
  | 'REVIEW_PHOTO_TOO_LARGE'
  | 'REVIEW_PHOTO_LIMIT_REACHED'
  | 'REVIEW_PHOTO_NOT_FOUND'
  | Reuse<MalformedIdErrorCode, 'INVALID_PHOTO_ID'>;
