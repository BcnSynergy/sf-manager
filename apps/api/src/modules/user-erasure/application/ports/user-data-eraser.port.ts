export interface UserDataEraser {
  // Erases the personal data of a deactivated user, all or nothing: replaces
  // the name and email with placeholders, voids the password, and deletes the
  // registered signature, the draft reviews with their photos, the sessions
  // and the password reset links. Completed reviews are not touched (ADR-010).
  // Resolves the FILE_STORAGE keys of the deleted signature and photos, whose
  // files the caller deletes, or null, with nothing changed, when no
  // deactivated user that is still to be erased has this id. Rejects with
  // TransactionConflictError, with nothing changed, when it collides with a
  // concurrent change; it can then be repeated.
  erase(userId: string, at: Date): Promise<string[] | null>;
}

export const USER_DATA_ERASER = Symbol('USER_DATA_ERASER');
