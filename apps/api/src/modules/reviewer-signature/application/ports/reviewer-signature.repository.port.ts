import type { ReviewerSignature } from '../../domain/reviewer-signature';

// One row per user who registered a signature (reviewer-signature).
export interface ReviewerSignatureRepository {
  findByUserId(userId: string): Promise<ReviewerSignature | null>;

  // Records `storageKey` as the user's signature, creating or replacing the
  // row, and resolves it with the time of this write as `updatedAt`. Rejects
  // with UserNotActiveError when the user was deactivated meanwhile.
  save(userId: string, storageKey: string): Promise<ReviewerSignature>;

  // EN-243: the subset of `storageKeys` that some user's signature row
  // references. A row is only deleted with its file, when the data of its
  // user is erased (TD-63). Not scoped: the orphan file sweep is a system
  // task, never reached by a request.
  findReferencedStorageKeys(storageKeys: string[]): Promise<Set<string>>;

  // EN-243: whether any signature row exists. The sweep deletes nothing
  // under signatures/ when none does (sweepOrphanFiles).
  hasAnySignature(): Promise<boolean>;
}

export const REVIEWER_SIGNATURE_REPOSITORY = Symbol(
  'REVIEWER_SIGNATURE_REPOSITORY',
);
