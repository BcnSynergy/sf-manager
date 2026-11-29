import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { ThrottleStoreUnavailableError } from '../../application/ports/throttle-store-unavailable.error';
import type { ThrottleKeyHasher } from '../config/throttle-key.config';

// Postgres-backed ThrottlerStorage (login-rate-limit-hardening/design.md
// Decisions 4-6, TD-30). Wired into AuthModule through
// ThrottlerModule.forRootAsync.
//
// The key the library passes in is ThrottlerGuard.generateKey's unkeyed
// sha256 hex, and `throttlerName` is ignored because it is already part of
// that hash. It is stored as an HMAC of that hex under THROTTLE_KEY_SECRET
// (EN-6, see throttle-key.config.ts), so no raw IP is ever stored and a
// reader of the table cannot recompute the key from candidate addresses.
//
// Every timestamp comparison uses the database clock (now()), so all API
// instances agree on window boundaries regardless of clock drift.
//
// A storage failure of the counting statement is rethrown as
// ThrottleStoreUnavailableError and the attempt is refused (fail closed); the
// login route answers it with 503 and Retry-After (EN-12), other routes that
// share this storage with a 500. Under Prisma 7 + @prisma/adapter-pg a
// raw-query failure surfaces wrapped as P2010 (see the note in
// prisma-review-template.repository.ts); it is kept as the error's cause.

// @nestjs/throttler 6.4.0 does not re-export ThrottlerStorageRecord from its
// package index, so derive it from the interface instead of deep-importing.
type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

// Upper bound on expired rows removed per cleanup, so one login can never pay
// for an unbounded delete (Decision 6).
const CLEANUP_BATCH_SIZE = 100;

// Upper bound on the cleanup statement's runtime. The cleanup is awaited on the
// login path and shares the single Prisma pool with the whole API, so a slow or
// lock-starved delete must give its connection back quickly (TD-35). A
// healthy batch of 100 index-ordered rows takes a few milliseconds; on timeout
// the failure is logged and the login proceeds.
const CLEANUP_STATEMENT_TIMEOUT_MS = 500;

// Upper bound on the wait for a pooled connection before the cleanup's
// transaction starts (EN-22). Prisma's default maxWait is 2 s, so under pool
// exhaustion the login would wait far longer than the statement timeout
// above suggests; past this bound the cleanup is skipped (logged) instead.
const CLEANUP_MAX_WAIT_MS = 500;

// Upper bound on the whole cleanup transaction once started. The statement
// timeout bounds the DELETE only, not set_config, COMMIT or a network stall;
// Prisma's default here is 5 s.
const CLEANUP_TRANSACTION_TIMEOUT_MS = 1000;

@Injectable()
export class PrismaThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(PrismaThrottlerStorage.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hashKey: ThrottleKeyHasher,
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerStorageRecord> {
    const storedKey = this.hashKey(key);
    // ttl and blockDuration are milliseconds, cast to bigint so values above
    // 2^31-1 cannot overflow and fail every login closed (interval * bigint
    // is evaluated as double precision).
    //
    // Window and block ends are anchored on now() truncated to milliseconds:
    // the columns are timestamptz(3), which ROUNDS, so an untruncated
    // now() + ttl could be stored up to 0.5 ms later than ttl and make
    // CEIL(seconds remaining) report one second too many (observed: 61 for a
    // 60 s window). Truncating keeps timeToExpire <= ceil(ttl / 1000).
    //
    // One atomic statement (Decision 5). `anchor` computes the window and
    // block ends once (EN-21). In ON CONFLICT DO UPDATE the sub-select reads
    // the pre-update row `t`, and `new_window` names the one predicate the
    // three columns share (EN-9):
    //   (A) still blocked          -> no update (DO UPDATE ... WHERE), hit not counted
    //   (B/C) block or window over -> new window, hits = 1
    //   (D) live window            -> hits + 1, block when it exceeds limit
    // A window that ends exactly now() counts as over here (<=), while the
    // cleanup deletes only rows whose "expiresAt" is already past (<): a row
    // at the boundary is reset by its next hit or deleted by a later cleanup,
    // never both by one statement. With a limit below 1 the first hit of a
    // window is never blocked; the config rejects such limits.
    // "expiresAt" (later of window end and block end, for the indexed cleanup,
    // TD-35) is not written here: a BEFORE trigger derives it on every write.
    // Case (A) is excluded by the DO UPDATE ... WHERE below, so a blocked
    // attempt only takes the row lock (a small lock record in WAL) and writes
    // no new tuple version (no dead tuple, no index churn); the upsert CTE
    // yields no row. The `skipped` CTE then reports
    // the locked row from the same statement, so both branches share one now():
    // the block cannot "end" between the skipped update and the read, and a
    // concurrent cleanup cannot delete the row in between.
    const run = () =>
      this.prisma.$queryRaw<ThrottlerStorageRecord[]>`
      WITH anchor AS (
        SELECT
          date_trunc('milliseconds', now()) + ${ttl}::bigint * interval '1 millisecond' AS window_end,
          date_trunc('milliseconds', now()) + ${blockDuration}::bigint * interval '1 millisecond' AS block_end
      ),
      upsert AS (
      INSERT INTO "ThrottleCounter" AS t ("key", "hits", "windowEndsAt", "blockedUntil")
      SELECT ${storedKey}, 1, anchor.window_end, NULL FROM anchor
      ON CONFLICT ("key") DO UPDATE SET ("hits", "windowEndsAt", "blockedUntil") = (
        SELECT
          CASE WHEN s.new_window THEN 1 ELSE t."hits" + 1 END,
          CASE WHEN s.new_window THEN anchor.window_end ELSE t."windowEndsAt" END,
          CASE
            WHEN s.new_window THEN NULL
            WHEN t."hits" + 1 > ${limit}::int THEN anchor.block_end
            ELSE NULL
          END
        FROM anchor,
          LATERAL (
            SELECT (t."blockedUntil" IS NOT NULL OR t."windowEndsAt" <= now()) AS new_window
          ) s
      )
      WHERE t."blockedUntil" IS NULL OR t."blockedUntil" <= now()
      RETURNING *
      ),
      -- FOR UPDATE re-reads the latest committed version of the row this very
      -- statement just locked (a plain snapshot read could return the stale
      -- pre-wait version of a concurrent attempt).
      skipped AS (
        SELECT t."hits", t."windowEndsAt", t."blockedUntil"
        FROM "ThrottleCounter" t
        WHERE t."key" = ${storedKey} AND NOT EXISTS (SELECT 1 FROM upsert)
        FOR UPDATE
      ),
      result AS (
        SELECT "hits", "windowEndsAt", "blockedUntil" FROM upsert
        UNION ALL
        SELECT "hits", "windowEndsAt", "blockedUntil" FROM skipped
      )
      SELECT
        "hits" AS "totalHits",
        GREATEST(0, CEIL(EXTRACT(EPOCH FROM ("windowEndsAt" - now()))))::int AS "timeToExpire",
        ("blockedUntil" IS NOT NULL AND "blockedUntil" > now()) AS "isBlocked",
        CASE WHEN "blockedUntil" > now()
          THEN CEIL(EXTRACT(EPOCH FROM ("blockedUntil" - now())))::int
          ELSE 0
        END AS "timeToBlockExpire"
      FROM result
    `;

    // One empty result is legitimate: this statement's snapshot predates a
    // row a concurrent first attempt inserted, the upsert then skipped because
    // that row became blocked, and the snapshot read cannot see it. A fresh
    // statement sees it, so retry once, and say so at debug (EN-31): a rise
    // in retries would point at a driver or contention change.
    let row: ThrottlerStorageRecord | undefined;
    try {
      row = (await run())[0];
      if (row === undefined) {
        this.logger.debug(
          'ThrottleCounter increment retried: the first statement saw no row',
        );
        row = (await run())[0];
      }
    } catch (error) {
      throw new ThrottleStoreUnavailableError(error);
    }
    if (row === undefined) {
      // Two statements in a row found nothing, which the reasoning above rules
      // out short of a driver contract change or an unexpected delete. Fail
      // closed rather than let the attempt through uncounted. A broken
      // invariant is a bug, not an outage, so it stays a plain error (500).
      throw new Error('ThrottleCounter increment returned no row');
    }

    // A new row or a reset window: the only moments the table can have grown,
    // so the only moments cleanup runs (Decision 6).
    if (row.totalHits === 1) {
      await this.deleteExpired();
    }

    return {
      totalHits: row.totalHits,
      timeToExpire: row.timeToExpire,
      isBlocked: row.isBlocked,
      timeToBlockExpire: row.timeToBlockExpire,
    };
  }

  // Best-effort, bounded cleanup. SKIP LOCKED never waits on a row a
  // concurrent increment holds, and FOR UPDATE re-checks the WHERE clause
  // against the newest row version, so a row a concurrent increment just
  // revived is not deleted. Failures are swallowed: cleanup must never gate
  // an otherwise-successful login (same precedent as the token denylist's
  // deleteExpired() in LoginUseCase/LogoutUseCase).
  private async deleteExpired(): Promise<void> {
    try {
      await this.prisma.$transaction(
        async (tx) => {
          // set_config(..., true) is SET LOCAL with a bindable value: the
          // timeout ends with the transaction, so it can never leak onto the
          // pooled connection and affect other queries.
          await tx.$executeRaw`
          SELECT set_config('statement_timeout', ${`${CLEANUP_STATEMENT_TIMEOUT_MS}ms`}, true)
        `;
          await tx.$executeRaw`
          DELETE FROM "ThrottleCounter" WHERE "key" IN (
            SELECT "key" FROM "ThrottleCounter"
            WHERE "expiresAt" < now()
            LIMIT ${CLEANUP_BATCH_SIZE}::int
            FOR UPDATE SKIP LOCKED
          )
        `;
        },
        {
          maxWait: CLEANUP_MAX_WAIT_MS,
          timeout: CLEANUP_TRANSACTION_TIMEOUT_MS,
        },
      );
    } catch (error) {
      // Swallowed (see above) but not silent: a persistently failing cleanup
      // would otherwise let the table grow unnoticed.
      this.logger.warn(
        `ThrottleCounter cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
