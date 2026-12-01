// Thrown by `OpenReviewSessionUseCase` and `CompleteReviewSessionUseCase`
// when the performer's role may not perform a review of the template's
// frequency (`canPerformReview`, review-session-management "Annual Reviews
// Are Reserved for Maintenance Technicians"). The presentation layer maps
// this to 403 { code: ANNUAL_REVIEW_NOT_ALLOWED }.
export class AnnualReviewNotAllowedError extends Error {
  constructor() {
    super('Only a maintenance technician can perform an annual review');
    this.name = 'AnnualReviewNotAllowedError';
  }
}
