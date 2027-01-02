// Thrown by `OpenReviewSessionUseCase` and `CompleteReviewSessionUseCase` when
// the community has no active element of the template's type
// (review-session-management "A Review Needs an Active Element of Its Type").
// The presentation layer maps this to 409 { code: NO_ACTIVE_ELEMENTS }.
export class NoActiveElementsError extends Error {
  constructor() {
    super('The community has no active element of this type to review');
    this.name = 'NoActiveElementsError';
  }
}
