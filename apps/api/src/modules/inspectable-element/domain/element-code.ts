import {
  ELEMENT_CODE_ALPHABET,
  ELEMENT_CODE_LENGTH,
} from '@sf-manager/validation';

// design.md Decision 1 + Decision 2: `code` is a plain field, not a Value
// Object — this module only re-exports the single alphabet/length
// declaration (packages/validation) (no VO, per ADR-006).
export { ELEMENT_CODE_ALPHABET, ELEMENT_CODE_LENGTH };
