import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import type {
  LoginBlock,
  LoginFailureLimiter,
} from '../../application/ports/login-failure-limiter.port';
import { ThrottleStoreUnavailableError } from '../../application/ports/throttle-store-unavailable.error';
import type { LoginEmailRateLimitConfig } from '../config/login-rate-limit.config';
import type { ThrottleKeyHasher } from '../config/throttle-key.config';

// Postgres-backed per-email failed-login limiter (login-account-lockout/
// design.md Decisions 3, 4 and 7, TD-31). One "ThrottleCounter" row per
// normalized email, next to the per-client-key rows of PrismaThrottlerStorage:
// same table, same expiresAt trigger, same cleanup (that adapter's bounded
// deleteExpired removes any expired row, whatever its key), so no migration.
//
// The key is HMAC-SHA-256("login-email:" + normalizedEmail) under
// THROTTLE_KEY_SECRET (EN-6, see throttle-key.config.ts): the raw email never
// reaches SQL, a row or a log, and without the secret a reader of the table
// or the logs cannot test candidate emails against it. The per-client-key
// rows (PrismaThrottlerStorage) are HMACs of the library's own sha256 hex
// key, a different preimage, so the two namespaces cannot collide in
// practice.
//
// Every timestamp comparison uses the database clock (now()), so all API
// instances agree on window boundaries regardless of clock drift. A storage
// failure surfaces to the caller as ThrottleStoreUnavailableError (EN-12),
// and the caller fails closed (see LoginFailureLimiter).
const EMAIL_KEY_PREFIX = 'login-email:';

@Injectable()
export class PrismaLoginFailureLimiter implements LoginFailureLimiter {
  private readonly logger = new Logger(PrismaLoginFailureLimiter.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: LoginEmailRateLimitConfig,
    private readonly hashKey: ThrottleKeyHasher,
  ) {}

  private keyFor(email: string): string {
    return this.hashKey(EMAIL_KEY_PREFIX + email);
  }

  private async fromStore<T>(query: PromiseLike<T>): Promise<T> {
    try {
      return await query;
    } catch (error) {
      throw new ThrottleStoreUnavailableError(error);
    }
  }

  async getBlock(email: string): Promise<LoginBlock> {
    const key = this.keyFor(email);
    // Single primary-key read; writes nothing. A row whose block has ended
    // does not match, so an expired block reads as "not blocked" without
    // waiting for the next failure to clear it.
    const rows = await this.fromStore(
      this.prisma.$queryRaw<{ retryAfterSeconds: number }[]>`
        SELECT CEIL(EXTRACT(EPOCH FROM ("blockedUntil" - now())))::int AS "retryAfterSeconds"
        FROM "ThrottleCounter"
        WHERE "key" = ${key} AND "blockedUntil" > now()
      `,
    );
    const row = rows[0];
    return row === undefined
      ? { blocked: false }
      : { blocked: true, retryAfterSeconds: row.retryAfterSeconds };
  }

  async recordFailure(email: string): Promise<void> {
    const key = this.keyFor(email);
    const { maxFailures, windowMs } = this.config;

    // windowMs is milliseconds, cast to bigint so values above 2^31-1 cannot
    // overflow (interval * bigint is evaluated as double precision).
    //
    // Window and block ends are anchored on now() truncated to milliseconds:
    // the columns are timestamptz(3), which ROUNDS, so an untruncated
    // now() + window could be stored up to 0.5 ms later than the window and
    // make CEIL(seconds remaining) report one second too many (same reason as
    // PrismaThrottlerStorage.increment).
    //
    // One atomic statement. `anchor` computes the window end once, and the
    // block lasts one window, so it is also the block end (EN-25). In
    // ON CONFLICT DO UPDATE the sub-select reads the pre-update row `t`, and
    // `new_window` names the one predicate the three columns share:
    //   (A) still blocked          -> no update (DO UPDATE ... WHERE): the
    //                                 failure is not counted, the block is
    //                                 not extended and no tuple is written
    //   (B/C) block or window over -> new window, hits = 1
    //   (D) live window            -> hits + 1
    // The block starts on the failure that REACHES maxFailures (>=, unlike
    // the library's >): the 5th failure is evaluated and blocks, the 6th
    // attempt is rejected by getBlock. The fixed window is anchored on the
    // first failure. A new window's first failure blocks at once only when
    // maxFailures is 1.
    // "expiresAt" is not written: a BEFORE trigger derives it on every write.
    //
    // RETURNING yields a row only when this very statement inserted or
    // updated one; "blocked" is true only when it set the block, because a
    // row that was already blocked is skipped and returns nothing. Exactly one
    // concurrent failure therefore observes the transition. An empty result
    // needs no retry (unlike PrismaThrottlerStorage.increment, the caller
    // gets nothing back): it always means another statement blocked the row.
    const rows = await this.fromStore(
      this.prisma.$queryRaw<{ blocked: boolean }[]>`
      WITH anchor AS (
        SELECT
          date_trunc('milliseconds', now()) + ${windowMs}::bigint * interval '1 millisecond' AS window_end,
          1 >= ${maxFailures}::int AS first_failure_blocks
      )
      INSERT INTO "ThrottleCounter" AS t ("key", "hits", "windowEndsAt", "blockedUntil")
      SELECT
        ${key}, 1, anchor.window_end,
        CASE WHEN anchor.first_failure_blocks THEN anchor.window_end END
      FROM anchor
      ON CONFLICT ("key") DO UPDATE SET ("hits", "windowEndsAt", "blockedUntil") = (
        SELECT
          CASE WHEN s.new_window THEN 1 ELSE t."hits" + 1 END,
          CASE WHEN s.new_window THEN anchor.window_end ELSE t."windowEndsAt" END,
          CASE
            WHEN s.new_window AND anchor.first_failure_blocks THEN anchor.window_end
            WHEN s.new_window THEN NULL
            WHEN t."hits" + 1 >= ${maxFailures}::int THEN anchor.window_end
            ELSE NULL
          END
        FROM anchor,
          LATERAL (
            SELECT (t."blockedUntil" IS NOT NULL OR t."windowEndsAt" <= now()) AS new_window
          ) s
      )
      WHERE t."blockedUntil" IS NULL OR t."blockedUntil" <= now()
      RETURNING ("blockedUntil" IS NOT NULL) AS "blocked"
    `,
    );

    if (rows[0]?.blocked === true) {
      // The hash is the only identifier logged: the raw email never reaches
      // the logger (design.md Decision 7).
      this.logger.warn(
        `Login email limit reached; bucket ${key} blocked for ${windowMs / 1000}s`,
      );
    }
  }

  async reset(email: string): Promise<void> {
    const key = this.keyFor(email);
    await this.fromStore(
      this.prisma.$executeRaw`
        DELETE FROM "ThrottleCounter" WHERE "key" = ${key}
      `,
    );
  }
}
