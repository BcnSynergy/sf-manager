import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { RefreshThrottlerGuard } from './refresh-throttler.guard';

type HandleRequest = (props: ThrottlerRequest) => Promise<boolean>;

// TD-5 S7: the refresh limit comes from REFRESH_RATE_LIMIT_CONFIG (read once
// at boot, so an invalid value stops startup), not from the module-wide
// throttler that carries login's limit.
describe('RefreshThrottlerGuard', () => {
  let parent: jest.SpyInstance;
  let guard: RefreshThrottlerGuard;

  const call = (props: ThrottlerRequest) =>
    (guard as unknown as { handleRequest: HandleRequest }).handleRequest(props);

  function propsFor(name: string): ThrottlerRequest {
    return {
      limit: 1000,
      ttl: 900_000,
      blockDuration: 900_000,
      throttler: { name, limit: 1000, ttl: 900_000 },
    } as unknown as ThrottlerRequest;
  }

  beforeEach(() => {
    guard = new RefreshThrottlerGuard(
      { throttlers: [] },
      {} as ThrottlerStorage,
      new Reflector(),
      { maxAttempts: 7, windowMs: 45_000 },
    );
    parent = jest
      .spyOn(
        ThrottlerGuard.prototype as unknown as { handleRequest: HandleRequest },
        'handleRequest',
      )
      .mockResolvedValue(true);
  });

  // Restored even when an assertion fails, so later tests in the worker see
  // the real ThrottlerGuard (EN-139).
  afterEach(() => {
    parent.mockRestore();
  });

  it('applies the configured refresh limit and window to the login throttler, blocking for one window', async () => {
    await call(propsFor('default'));

    expect(parent).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 7, ttl: 45_000, blockDuration: 45_000 }),
    );
  });

  // EN-139: only the module-wide login throttler is replaced; any other
  // throttler a module registers keeps its own limits on this route.
  it('leaves any other throttler unchanged', async () => {
    const other = propsFor('burst');

    await call(other);

    expect(parent).toHaveBeenCalledWith(other);
  });
});
