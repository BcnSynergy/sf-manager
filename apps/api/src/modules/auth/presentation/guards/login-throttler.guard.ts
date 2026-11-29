import { ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { loginEmailSchema } from '@sf-manager/validation';
import {
  LOGIN_FAILURE_LIMITER,
  type LoginBlock,
  type LoginFailureLimiter,
} from '../../application/ports/login-failure-limiter.port';
import { ThrottleStoreUnavailableError } from '../../application/ports/throttle-store-unavailable.error';
import { throttleStoreUnavailable } from '../throttle-store-unavailable';
import { toClientKey } from './client-key';

// design.md Decision 2: overrides the tracker. The library still hashes the
// key and owns counting, blocking and headers.
//
// login-account-lockout Decision 5: when the client key blocks, the library
// answers with the client key's Retry-After only. If the request also names an
// email that is blocked for longer, telling the client the shorter wait would
// send it back early, so the override raises Retry-After to the larger value.
// The constructor only re-declares the inherited parameters (Nest cannot
// resolve a subclass constructor from the parent's metadata once it adds one)
// plus the limiter.
// EN-36: bound on the advisory email block read on the rejected path. A
// hanging store would otherwise delay every rejected login. It bounds the
// response only: the pending query keeps its pool connection until it ends.
const BLOCK_READ_TIMEOUT_MS = 500;

// Cap on advisory block reads still running. The timeout above frees the
// response, not the query, so without a cap attack traffic against a hanging
// store could stack up detached queries and starve the pool. Past the cap
// the read is skipped and the client key's Retry-After stands.
export const MAX_BLOCK_READS_IN_FLIGHT = 10;

// EN-40: at most one block-read warning per interval, so the log volume of a
// store outage does not grow with attack traffic.
const BLOCK_READ_WARN_INTERVAL_MS = 60_000;

@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  // Not named `logger`: ThrottlerGuard declares a protected `logger` since
  // 6.7.1, and a private field of the same name fails the build (TS2415).
  private readonly loginLogger = new Logger(LoginThrottlerGuard.name);
  private blockReadsInFlight = 0;
  private lastBlockReadWarnAt: number | undefined;
  private suppressedBlockReadWarns = 0;

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    @Inject(LOGIN_FAILURE_LIMITER)
    private readonly failureLimiter: LoginFailureLimiter,
  ) {
    super(options, storageService, reflector);
  }

  // EN-12: a client-key counter outage answers 503 with Retry-After instead
  // of a generic 500. Any other error propagates unchanged.
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await super.canActivate(context);
    } catch (error) {
      if (error instanceof ThrottleStoreUnavailableError) {
        const { res } = this.getRequestResponse(context);
        throw throttleStoreUnavailable(
          error,
          res as { setHeader(name: string, value: string): unknown },
          this.loginLogger,
        );
      }
      throw error;
    }
  }

  protected override getTracker(req: Record<string, any>): Promise<string> {
    return Promise.resolve(toClientKey(req.ip));
  }

  // Read-only: the rejected request evaluates no credentials and records no
  // email failure. The read is advisory: the request is denied either way, so
  // a storage error is logged at warn (never with the email) and the response
  // stays the client key's 429. Failing closed here would protect nothing and
  // lose the 429 and its Retry-After. The email check and the failure record
  // in the login use case still fail closed.
  //
  // The override relies on the library having already set the client key's
  // Retry-After header before it calls throwThrottlingException, so the larger
  // value written here replaces it.
  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const { req, res } = this.getRequestResponse(context);
    // Guards run before the validation pipe, so the body is still raw input.
    const body = req.body as { email?: unknown } | undefined;
    const email = loginEmailSchema.safeParse(body?.email);
    if (email.success) {
      const read = this.startBlockRead(email.data);
      if (read === undefined) {
        // A deliberate skip, not a failed read: the store may be healthy and
        // merely busy, so it is never reported as a warning.
        this.loginLogger.debug(
          `Email block read skipped: ${MAX_BLOCK_READS_IN_FLIGHT} earlier reads still pending`,
        );
      } else {
        try {
          const block = await this.withTimeout(read);
          if (
            block.blocked &&
            block.retryAfterSeconds > detail.timeToBlockExpire
          ) {
            (res as { header(name: string, value: number): void }).header(
              'Retry-After',
              block.retryAfterSeconds,
            );
          }
        } catch (error) {
          this.warnBlockReadFailed(error);
        }
      }
    }
    return super.throwThrottlingException(context, detail);
  }

  // Takes a slot under the cap and starts the read, or returns undefined past
  // the cap. The check and the increment live here together and run with no
  // await in between, so concurrent requests cannot both pass the check.
  private startBlockRead(email: string): Promise<LoginBlock> | undefined {
    if (this.blockReadsInFlight >= MAX_BLOCK_READS_IN_FLIGHT) {
      return undefined;
    }
    this.blockReadsInFlight++;
    // Called inside then() so a synchronous throw becomes a rejection and
    // still releases the slot below.
    const read = Promise.resolve().then(() =>
      this.failureLimiter.getBlock(email),
    );
    const release = () => {
      this.blockReadsInFlight--;
    };
    read.then(release, release);
    return read;
  }

  private async withTimeout(read: Promise<LoginBlock>): Promise<LoginBlock> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`timed out after ${BLOCK_READ_TIMEOUT_MS} ms`)),
        BLOCK_READ_TIMEOUT_MS,
      );
    });
    try {
      return await Promise.race([read, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Never logs the email: only the error's message.
  private warnBlockReadFailed(error: unknown): void {
    const now = Date.now();
    if (
      this.lastBlockReadWarnAt !== undefined &&
      now - this.lastBlockReadWarnAt < BLOCK_READ_WARN_INTERVAL_MS
    ) {
      this.suppressedBlockReadWarns++;
      return;
    }
    const suppressed =
      this.suppressedBlockReadWarns > 0
        ? ` (${this.suppressedBlockReadWarns} similar warnings suppressed since the last one)`
        : '';
    this.lastBlockReadWarnAt = now;
    this.suppressedBlockReadWarns = 0;
    this.loginLogger.warn(
      `Email block read failed on a rate-limited login: ${error instanceof Error ? error.message : 'unknown error'}${suppressed}`,
    );
  }
}
