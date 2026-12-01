// Machine-readable discriminators for the 400/403/404/409 causes reachable
// on the review-session routes (design.md Decision 4's rejection matrix).
// Phase 5 adds ELEMENT_NOT_FOUND and ANSWERS_DO_NOT_MATCH_TEMPLATE; Phase 6
// adds UNREVIEWED_ELEMENTS_WITHOUT_REASON. Tech-debt cleanup adds
// INVALID_SESSION_ID — the `:sessionId` UUID-validation pipe shared by this
// controller and review-history.controller.ts (session-id.pipe.ts).
// uuid-path-validation branch adds INVALID_ELEMENT_ID (recordEntry's
// `:elementId` on this controller, and readElementHistory's `:elementId` on
// review-history.controller.ts) and INVALID_COMMUNITY_ID
// (readElementHistory's `:communityId`) — both built via the shared
// uuidParamPipe() factory, same convention as INVALID_SESSION_ID.
export type ReviewSessionErrorCode =
  | 'COMMUNITY_NOT_IN_SCOPE'
  | 'ACTIVE_TEMPLATE_NOT_FOUND'
  | 'ANNUAL_REVIEW_NOT_ALLOWED'
  | 'OPEN_DRAFT_ALREADY_EXISTS'
  | 'REVIEW_SESSION_NOT_FOUND'
  | 'REVIEW_SESSION_NOT_EDITABLE'
  | 'ELEMENT_NOT_FOUND'
  | 'ANSWERS_DO_NOT_MATCH_TEMPLATE'
  | 'MISSING_OBSERVATIONS'
  | 'MISSING_ANSWERS'
  | 'UNREVIEWED_ELEMENTS_WITHOUT_REASON'
  | 'SIGNATURE_REQUIRED'
  | 'INVALID_SESSION_ID'
  | 'INVALID_ELEMENT_ID'
  | 'INVALID_COMMUNITY_ID'
  | 'INVALID_PHOTO_ID'
  | 'REVIEW_PHOTO_UPLOAD_INVALID'
  | 'REVIEW_PHOTO_FILE_MISSING'
  | 'REVIEW_PHOTO_TOO_LARGE'
  | 'REVIEW_PHOTO_UNSUPPORTED_FORMAT'
  | 'REVIEW_PHOTO_LIMIT_REACHED'
  | 'REVIEW_PHOTO_NOT_FOUND';
// EN-164 adds INVALID_PHOTO_ID (`:photoId`) and the REVIEW_PHOTO_* codes of
// the photo routes on review-photo.controller.ts.
