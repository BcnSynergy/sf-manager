import type { MalformedIdErrorCode } from './malformed-id';

// /checklist-questions: 404 for an unknown or soft-deleted question.
export type ChecklistQuestionErrorCode =
  'CHECKLIST_QUESTION_NOT_FOUND' | Extract<MalformedIdErrorCode, 'INVALID_QUESTION_ID'>;
