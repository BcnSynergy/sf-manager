import type { ChecklistQuestionErrorCode } from './checklist-question';
import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /review-templates: 404 and 409 causes. CHECKLIST_QUESTION_NOT_FOUND belongs
// to checklist-question and is also reachable here, when a selected question
// is unknown or soft-deleted.
export type ReviewTemplateErrorCode =
  | 'REVIEW_TEMPLATE_NOT_FOUND'
  | 'REVIEW_TEMPLATE_NOT_EDITABLE'
  | 'REVIEW_TEMPLATE_EMPTY'
  | 'REVIEW_TEMPLATE_DRAFT_EXISTS'
  | 'REVIEW_TEMPLATE_ACTIVATION_CONFLICT'
  | Reuse<ChecklistQuestionErrorCode, 'CHECKLIST_QUESTION_NOT_FOUND'>
  | Reuse<MalformedIdErrorCode, 'INVALID_TEMPLATE_ID'>;
