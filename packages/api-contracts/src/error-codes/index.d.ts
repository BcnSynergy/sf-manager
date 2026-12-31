import type { PasswordResetErrorCode } from './auth';
import type { ChecklistQuestionErrorCode } from './checklist-question';
import type { CommunityErrorCode } from './community';
import type { InspectableElementErrorCode } from './inspectable-element';
import type { MaintenanceCompanyErrorCode } from './maintenance-company';
import type { MalformedIdErrorCode } from './malformed-id';
import type { OrganizationProfileErrorCode } from './organization-profile';
import type { ReviewPhotoErrorCode, ReviewSessionErrorCode } from './review-session';
import type { ReviewTemplateErrorCode } from './review-template';
import type { ReviewerSignatureErrorCode } from './reviewer-signature';
import type { UserErrorCode } from './users';

export type { PasswordResetErrorCode } from './auth';
export type { ChecklistQuestionErrorCode } from './checklist-question';
export type { CommunityErrorCode } from './community';
export type { InspectableElementErrorCode } from './inspectable-element';
export type { MaintenanceCompanyErrorCode } from './maintenance-company';
export type { MalformedIdErrorCode } from './malformed-id';
export type { OrganizationProfileErrorCode } from './organization-profile';
export type { ReviewPhotoErrorCode, ReviewSessionErrorCode } from './review-session';
export type { ReviewTemplateErrorCode } from './review-template';
export type { ReviewerSignatureErrorCode } from './reviewer-signature';
export type { UserErrorCode } from './users';

// Every value the API can send in the `code` field of an error body.
export type ApiErrorCode =
  | PasswordResetErrorCode
  | ChecklistQuestionErrorCode
  | CommunityErrorCode
  | InspectableElementErrorCode
  | MaintenanceCompanyErrorCode
  | MalformedIdErrorCode
  | OrganizationProfileErrorCode
  | ReviewPhotoErrorCode
  | ReviewSessionErrorCode
  | ReviewTemplateErrorCode
  | ReviewerSignatureErrorCode
  | UserErrorCode;
