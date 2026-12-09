// Thrown by `CompleteReviewSessionUseCase` when the performer has no user
// record to take the signer's name from. Believed unreachable: the actor is
// an authenticated, active user, so its row exists (EN-294). It is not
// mapped by the presentation layer, so it surfaces as a 500 like any other
// unexpected failure.
export class PerformerNotFoundError extends Error {
  constructor(userId: string) {
    super(`Performer ${userId} has no user record`);
    this.name = 'PerformerNotFoundError';
  }
}
