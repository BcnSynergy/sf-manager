// EN-12: raised by the login counter adapters (PrismaThrottlerStorage and
// PrismaLoginFailureLimiter) when their store fails. The login handler maps
// it to 503 with Retry-After, so a storage outage can be told apart from a
// bug, which stays a 500. The message carries the cause's message and never
// the email (the adapters only ever see its keyed hash in SQL).
export class ThrottleStoreUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `Login throttle store unavailable: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
    this.name = 'ThrottleStoreUnavailableError';
  }
}
