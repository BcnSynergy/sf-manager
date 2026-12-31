import type { MalformedIdErrorCode } from './malformed-id';

// /communities/:communityId/inspectable-elements: the two 404 causes, "this
// community is gone" and "this element is gone".
export type InspectableElementErrorCode =
  | 'COMMUNITY_NOT_FOUND'
  | 'INSPECTABLE_ELEMENT_NOT_FOUND'
  | Extract<MalformedIdErrorCode, 'INVALID_COMMUNITY_ID' | 'INVALID_ELEMENT_ID'>;
