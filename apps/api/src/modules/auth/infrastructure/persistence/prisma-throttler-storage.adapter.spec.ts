import { createHmac } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { createThrottleKeyHasher } from '../config/throttle-key.config';
import { ThrottleStoreUnavailableError } from '../../application/ports/throttle-store-unavailable.error';
import { PrismaThrottlerStorage } from './prisma-throttler-storage.adapter';

// Failure-path unit tests (login-rate-limit-hardening/design.md Decisions 4-6).
// The SQL itself is proven in the integration spec; here only the error
// policy is pinned: the upsert fails closed, the cleanup never fails a login.
describe('PrismaThrottlerStorage (failure paths)', () => {
  const row = {
    totalHits: 1,
    timeToExpire: 60,
    isBlocked: false,
    timeToBlockExpire: 0,
  };

  let queryRaw: jest.Mock;
  let executeRaw: jest.Mock;
  let transaction: jest.Mock;
  let storage: ThrottlerStorage;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    queryRaw = jest.fn();
    executeRaw = jest.fn();
    // The cleanup runs inside an interactive transaction; the callback gets a
    // client whose $executeRaw is the same mock, so call order is observable.
    transaction = jest.fn((callback: (tx: unknown) => Promise<unknown>) =>
      callback({ $executeRaw: executeRaw }),
    );
    storage = new PrismaThrottlerStorage(
      {
        $queryRaw: queryRaw,
        $transaction: transaction,
      } as unknown as PrismaService,
      createThrottleKeyHasher('test-throttle-key-secret-0123456789ab'),
    );
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  // EN-12: the failure surfaces as ThrottleStoreUnavailableError (mapped to
  // 503 on the login route), with the driver error kept as its cause.
  it('fails closed: rejects with ThrottleStoreUnavailableError when the upsert query rejects', async () => {
    const dbError = new Error('db down');
    queryRaw.mockRejectedValue(dbError);

    const result = storage.increment('k', 60_000, 10, 60_000, 'default');

    await expect(result).rejects.toBeInstanceOf(ThrottleStoreUnavailableError);
    await expect(result).rejects.toThrow('db down');
    await expect(result).rejects.toHaveProperty('cause', dbError);
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('resolves a blocked attempt from one statement, with no follow-up read', async () => {
    const blockedRow = { ...row, isBlocked: true, timeToBlockExpire: 42 };
    queryRaw.mockResolvedValueOnce([blockedRow]);

    await expect(
      storage.increment('k', 60_000, 10, 60_000, 'default'),
    ).resolves.toEqual(blockedRow);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  // EN-6: the library's unkeyed sha256 key never reaches SQL; only its HMAC
  // under THROTTLE_KEY_SECRET does, in both places the statement uses it.
  it('writes and reads the row under the HMAC of the key, never the key itself', async () => {
    queryRaw.mockResolvedValueOnce([row]);
    const libraryKey = 'a'.repeat(64);

    await storage.increment(libraryKey, 60_000, 10, 60_000, 'default');

    const [, ...values] = queryRaw.mock.calls[0] as unknown as [
      string[],
      ...unknown[],
    ];
    const expected = createHmac(
      'sha256',
      'test-throttle-key-secret-0123456789ab',
    )
      .update(libraryKey)
      .digest('hex');
    expect(values.filter((value) => value === expected)).toHaveLength(2);
    expect(values).not.toContain(libraryKey);
  });

  // EN-31: the retry is legitimate but must be visible, so a rise in retries
  // (a driver or contention change) can be noticed.
  it('retries once when the statement snapshot cannot see the row, and logs the retry at debug', async () => {
    const debugSpy = jest
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([row]);

    try {
      await expect(
        storage.increment('k', 60_000, 10, 60_000, 'default'),
      ).resolves.toEqual(row);
      expect(queryRaw).toHaveBeenCalledTimes(2);
      expect(debugSpy).toHaveBeenCalledTimes(1);
      expect(String(debugSpy.mock.calls[0][0])).toContain('retried');
    } finally {
      debugSpy.mockRestore();
    }
  });

  it('does not log a retry when the first statement returns the row', async () => {
    const debugSpy = jest
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    queryRaw.mockResolvedValueOnce([row]);

    try {
      await storage.increment('k', 60_000, 10, 60_000, 'default');
      expect(debugSpy).not.toHaveBeenCalled();
    } finally {
      debugSpy.mockRestore();
    }
  });

  it('fails closed when two statements in a row return no row', async () => {
    queryRaw.mockResolvedValue([]);

    const result = storage.increment('k', 60_000, 10, 60_000, 'default');

    // A broken invariant is a bug, not an outage: it must stay a 500.
    await expect(result).rejects.toThrow('returned no row');
    await expect(result).rejects.not.toBeInstanceOf(
      ThrottleStoreUnavailableError,
    );
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  // EN-22: under pool exhaustion the cleanup must not wait Prisma's default
  // 2 s for a connection, nor hold the login for its default 5 s once
  // started (statement_timeout bounds the DELETE only).
  it('bounds the cleanup transaction: 500 ms to get a connection, 1 s to finish', async () => {
    queryRaw.mockResolvedValue([row]);

    await storage.increment('k', 60_000, 10, 60_000, 'default');

    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 500,
      timeout: 1000,
    });
  });

  // The path a maxWait expiry takes: $transaction itself rejects before the
  // callback runs. The login still gets its record.
  it('still resolves with the record and logs a warning when the cleanup transaction cannot start', async () => {
    queryRaw.mockResolvedValue([row]);
    transaction.mockRejectedValueOnce(
      new Error('Unable to start a transaction in the given time.'),
    );

    await expect(
      storage.increment('k', 60_000, 10, 60_000, 'default'),
    ).resolves.toEqual(row);
    expect(executeRaw).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Unable to start a transaction'),
    );
  });

  it('bounds the cleanup with a transaction-local statement timeout set before the delete', async () => {
    queryRaw.mockResolvedValue([row]);

    await storage.increment('k', 60_000, 10, 60_000, 'default');

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(executeRaw).toHaveBeenCalledTimes(2);
    const [timeoutStrings, ...timeoutValues] = executeRaw.mock
      .calls[0] as unknown as [string[], ...unknown[]];
    expect(timeoutStrings.join('?')).toMatch(/set_config\('statement_timeout'/);
    expect(timeoutStrings.join('?')).toMatch(/true\)/);
    expect(timeoutValues).toEqual(['500ms']);
    const [deleteStrings] = executeRaw.mock.calls[1] as unknown as [string[]];
    expect(deleteStrings.join('?')).toMatch(/DELETE FROM "ThrottleCounter"/);
  });

  it('does not open a transaction for a hit that is not a new window', async () => {
    queryRaw.mockResolvedValue([{ ...row, totalHits: 2 }]);

    await storage.increment('k', 60_000, 10, 60_000, 'default');

    expect(transaction).not.toHaveBeenCalled();
  });

  it('still resolves with the record and logs a warning when cleanup rejects', async () => {
    queryRaw.mockResolvedValue([row]);
    executeRaw.mockRejectedValue(new Error('cleanup boom'));

    await expect(
      storage.increment('k', 60_000, 10, 60_000, 'default'),
    ).resolves.toEqual(row);
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('cleanup boom'),
    );
  });
});
