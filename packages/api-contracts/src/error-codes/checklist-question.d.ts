import type { MalformedIdErrorCode } from './malformed-id';
import type { Reuse } from './reuse';

// /checklist-questions: 404 for an unknown or soft-deleted question.
export type ChecklistQuestionErrorCode =
  'CHECKLIST_QUESTION_NOT_FOUND' | Reuse<MalformedIdErrorCode, 'INVALID_QUESTION_ID'>;
