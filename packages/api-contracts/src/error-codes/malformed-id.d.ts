// Coded 400s for a path id that is not a well-formed UUID, one per kind of id.
// The API raises them only through its uuidParamPipe() factory. The web gives
// them no message of their own: they fall back to the generic 400 message.
export type MalformedIdErrorCode =
  | 'INVALID_COMMUNITY_ID'
  | 'INVALID_COMPANY_ID'
  | 'INVALID_ELEMENT_ID'
  | 'INVALID_PHOTO_ID'
  | 'INVALID_QUESTION_ID'
  | 'INVALID_SESSION_ID'
  | 'INVALID_TEMPLATE_ID'
  | 'INVALID_USER_ID';
