// Thrown when a request that passed authentication tries to store data for a
// user who was deactivated meanwhile (TD-63). Presentation maps it to 401,
// the answer the user's next request gets.
export class UserNotActiveError extends Error {
  constructor() {
    super('The user is no longer active');
    this.name = 'UserNotActiveError';
  }
}
