import { HttpException, HttpStatus } from '@nestjs/common';
import { buildCodedError } from './coded-error';

// design.md Decision 1 (Open Question 5 resolution): the n=3 rule-of-three
// trigger fires on the envelope builder. These tests are also the apply-time
// verification the design flagged as an open item — confirming the response
// body stays byte-identical for BOTH the previously-verified 409 case and the
// previously-unverified 400 case (design.md Open Questions, last item).
describe('buildCodedError', () => {
  it('builds a 409 Conflict body carrying the given message and code', () => {
    const error = buildCodedError(
      HttpStatus.CONFLICT,
      'Email already in use.',
      'EMAIL_ALREADY_IN_USE',
    );

    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.CONFLICT,
      error: 'Conflict',
      message: 'Email already in use.',
      code: 'EMAIL_ALREADY_IN_USE',
    });
  });

  it('builds a 400 Bad Request body carrying the given message and code', () => {
    const error = buildCodedError(
      HttpStatus.BAD_REQUEST,
      'Maintenance company not found.',
      'MAINTENANCE_COMPANY_NOT_FOUND',
    );

    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'Bad Request',
      message: 'Maintenance company not found.',
      code: 'MAINTENANCE_COMPANY_NOT_FOUND',
    });
  });

  it('builds a 403 Forbidden body carrying the given message and code', () => {
    const error = buildCodedError(
      HttpStatus.FORBIDDEN,
      'Community is not in the actor scope.',
      'COMMUNITY_NOT_IN_SCOPE',
    );

    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.FORBIDDEN,
      error: 'Forbidden',
      message: 'Community is not in the actor scope.',
      code: 'COMMUNITY_NOT_IN_SCOPE',
    });
  });

  // review-session/design.md Decision 2: 409 UNREVIEWED_ELEMENTS_WITHOUT_REASON
  // is the first coded error that needs to carry more than {message, code} —
  // the offending element codes, so the UI can navigate straight to them.
  // Additive and optional: every existing call site (no 4th argument) keeps
  // the exact byte-identical shape asserted above.
  it('merges an optional extra payload into the body without disturbing the base shape', () => {
    const error = buildCodedError(
      HttpStatus.CONFLICT,
      'Active elements remain without a recorded review or reason.',
      'UNREVIEWED_ELEMENTS_WITHOUT_REASON',
      { elementCodes: ['CODE0000A1', 'CODE0000A2'] },
    );

    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.CONFLICT,
      error: 'Conflict',
      message: 'Active elements remain without a recorded review or reason.',
      code: 'UNREVIEWED_ELEMENTS_WITHOUT_REASON',
      elementCodes: ['CODE0000A1', 'CODE0000A2'],
    });
  });

  // TD-71: checked by `npm run typecheck`, not by Jest, which does not check
  // types. An unused @ts-expect-error fails the type check.
  it('accepts only codes of the API contract', () => {
    const error = buildCodedError(
      HttpStatus.CONFLICT,
      'Some conflict.',
      // @ts-expect-error -- not a code in @sf-manager/api-contracts
      'NOT_A_CONTRACT_CODE',
    );

    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('builds a 413 Payload Too Large body carrying the given message and code', () => {
    const error = buildCodedError(
      HttpStatus.PAYLOAD_TOO_LARGE,
      'The photo is too large.',
      'REVIEW_PHOTO_TOO_LARGE',
    );

    expect(error.getStatus()).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
    expect(error.getResponse()).toEqual({
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      error: 'Payload Too Large',
      message: 'The photo is too large.',
      code: 'REVIEW_PHOTO_TOO_LARGE',
    });
  });
});
