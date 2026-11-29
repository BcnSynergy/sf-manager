import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ThrottleStoreUnavailableError } from '../application/ports/throttle-store-unavailable.error';

// EN-12: how the login route answers a counter-store outage. The attempt is
// still refused (fail closed), but with 503 and a fixed Retry-After instead
// of a generic 500, and it is logged at error level under the error's own
// "Login throttle store unavailable" label, so an outage can be told apart
// from a bug. The body is generic: the cause never reaches the client.
export const THROTTLE_STORE_RETRY_AFTER_SECONDS = 30;

export function throttleStoreUnavailable(
  error: ThrottleStoreUnavailableError,
  response: { setHeader(name: string, value: string): unknown },
  logger: Logger,
): ServiceUnavailableException {
  logger.error(error.message);
  response.setHeader('Retry-After', String(THROTTLE_STORE_RETRY_AFTER_SECONDS));
  return new ServiceUnavailableException(
    'Login is temporarily unavailable. Try again later.',
  );
}
