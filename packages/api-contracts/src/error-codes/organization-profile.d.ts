// PUT /organization-profile/logo: the three 400 causes. The profile update has
// a single 400 cause, so it carries no code.
export type OrganizationProfileErrorCode =
  'LOGO_FILE_MISSING' | 'LOGO_UNSUPPORTED_FORMAT' | 'LOGO_UPLOAD_INVALID';
