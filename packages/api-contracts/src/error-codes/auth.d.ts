// Cause of the one 400 that confirming a password reset adds to the standard
// validation errors. Unknown, expired, used, replaced and soft-deleted-user
// tokens all carry it, so it reveals nothing about which.
export type PasswordResetErrorCode = 'INVALID_RESET_TOKEN';
