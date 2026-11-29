// EN-199: the API has started shutting down, so a reset request is refused
// instead of being answered 202 and then abandoned. The same for every
// email, so it reveals nothing about which ones have accounts.
export class PasswordResetUnavailableError extends Error {
  constructor() {
    super('Password reset is unavailable while the server shuts down');
    this.name = 'PasswordResetUnavailableError';
  }
}
