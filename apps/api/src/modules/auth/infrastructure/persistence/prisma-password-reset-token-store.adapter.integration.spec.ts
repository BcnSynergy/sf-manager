import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import type { NewPasswordResetToken } from '../../application/ports/password-reset-token-store.port';
import { PrismaPasswordResetTokenStore } from './prisma-password-reset-token-store.adapter';

// password-reset S4 and EN-196: against the real (per-run) Postgres, to
// prove what the in-memory fake only mirrors: the unique hash, the FK to
// User, the replace-unused rule, that completing a reset is atomic (exactly
// one of two concurrent calls wins) and that it is all or nothing (a failure
// in any step leaves the link usable, the hash and the sessions unchanged).
type InteractiveTransaction = (
  work: (tx: Prisma.TransactionClient) => Promise<unknown>,
) => Promise<unknown>;

describe('PrismaPasswordResetTokenStore (integration)', () => {
  let prisma: PrismaService;
  let store: PrismaPasswordResetTokenStore;
  let userId: string;
  let otherUserId: string;
  const createdUsers: string[] = [];

  const at = (iso: string) => new Date(iso);
  const T0 = '2026-11-15T10:00:00.000Z';
  const T_MID = '2026-11-15T10:10:00.000Z';
  const T_EXPIRY = '2026-11-15T10:30:00.000Z';
  const OLD_HASH = 'not-a-real-hash';
  const NEW_HASH = 'new-password-hash';

  function newToken(
    overrides: Partial<NewPasswordResetToken> = {},
  ): NewPasswordResetToken {
    return {
      id: randomUUID(),
      userId,
      tokenHash: randomUUID(),
      createdAt: at(T0),
      expiresAt: at(T_EXPIRY),
      ...overrides,
    };
  }

  function complete(tokenHash: string, now = at(T_MID)) {
    return store.completeReset({ tokenHash, passwordHash: NEW_HASH, now });
  }

  async function makeUser(
    overrides: { deletedAt?: Date } = {},
  ): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        fullName: 'Test User',
        id,
        email: `reset-store-${randomUUID()}@example.com`,
        passwordHash: OLD_HASH,
        role: 'SYSTEM_ADMIN',
        ...overrides,
      },
    });
    createdUsers.push(id);
    return id;
  }

  async function openSession(
    owner: string,
    client: Pick<Prisma.TransactionClient, 'refreshToken'> = prisma,
  ): Promise<string> {
    const id = randomUUID();
    await client.refreshToken.create({
      data: {
        id,
        tokenHash: randomUUID(),
        familyId: randomUUID(),
        userId: owner,
        createdAt: at(T0),
        expiresAt: at(T_EXPIRY),
        familyExpiresAt: at(T_EXPIRY),
      },
    });
    return id;
  }

  async function revokedAt(sessionId: string): Promise<Date | null> {
    const row = await prisma.refreshToken.findUniqueOrThrow({
      where: { id: sessionId },
    });
    return row.revokedAt;
  }

  async function passwordHashOf(id: string): Promise<string> {
    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    return row.passwordHash;
  }

  async function usedAt(tokenHash: string): Promise<Date | null> {
    const row = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash },
    });
    return row.usedAt;
  }

  // Runs the next transaction for real, with one of its model delegates
  // replaced.
  function replaceInNextTransaction(
    model: 'refreshToken' | 'passwordResetToken',
    replacement: (tx: Prisma.TransactionClient) => unknown,
  ): void {
    const realTransaction = prisma.$transaction.bind(
      prisma,
    ) as InteractiveTransaction;
    jest
      .spyOn(prisma, '$transaction')
      .mockImplementationOnce(
        (work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
          realTransaction((tx) =>
            work(
              new Proxy(tx, {
                get(target, property, receiver) {
                  return property === model
                    ? replacement(tx)
                    : (Reflect.get(target, property, receiver) as unknown);
                },
              }),
            ),
          ),
      );
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    store = new PrismaPasswordResetTokenStore(prisma);
    userId = await makeUser();
    otherUserId = await makeUser();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: createdUsers } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { userId: { in: createdUsers } },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await prisma.$disconnect();
  });

  it("completes a reset once: the link is spent, the hash replaced and only the user's sessions revoked", async () => {
    const owner = await makeUser();
    const token = newToken({ userId: owner });
    await store.createReplacingUnused(token);
    const mine = await openSession(owner);
    const theirs = await openSession(otherUserId);

    await expect(complete(token.tokenHash)).resolves.toEqual({
      userId: owner,
    });

    expect(await usedAt(token.tokenHash)).toEqual(at(T_MID));
    expect(await passwordHashOf(owner)).toBe(NEW_HASH);
    expect(await revokedAt(mine)).toEqual(at(T_MID));
    expect(await revokedAt(theirs)).toBeNull();
    await expect(complete(token.tokenHash)).resolves.toBeNull();
  });

  it('refuses an unknown hash and an expired token (the expiry instant itself is expired), changing nothing', async () => {
    const owner = await makeUser();
    const token = newToken({ userId: owner });
    await store.createReplacingUnused(token);
    const session = await openSession(owner);

    await expect(complete(randomUUID())).resolves.toBeNull();
    await expect(complete(token.tokenHash, at(T_EXPIRY))).resolves.toBeNull();

    expect(await usedAt(token.tokenHash)).toBeNull();
    expect(await passwordHashOf(owner)).toBe(OLD_HASH);
    expect(await revokedAt(session)).toBeNull();
  });

  it('refuses the link of a soft-deleted user without changing the hash or the sessions', async () => {
    const deleted = await makeUser({ deletedAt: at(T0) });
    const token = newToken({ userId: deleted });
    await store.createReplacingUnused(token);
    const session = await openSession(deleted);

    await expect(complete(token.tokenHash)).resolves.toBeNull();

    // The link is spent; nothing else changes.
    expect(await usedAt(token.tokenHash)).toEqual(at(T_MID));
    expect(await passwordHashOf(deleted)).toBe(OLD_HASH);
    expect(await revokedAt(session)).toBeNull();
  });

  it('rolls everything back when a step fails: the link stays usable, the hash and the sessions unchanged', async () => {
    const owner = await makeUser();
    const token = newToken({ userId: owner });
    await store.createReplacingUnused(token);
    const session = await openSession(owner);

    // Run the real transaction, but make its session revocation (the last
    // step, after the link is consumed and the hash replaced) fail.
    replaceInNextTransaction('refreshToken', () => ({
      updateMany: () => Promise.reject(new Error('revocation failed')),
    }));

    await expect(complete(token.tokenHash)).rejects.toThrow(
      'revocation failed',
    );

    expect(await usedAt(token.tokenHash)).toBeNull();
    expect(await passwordHashOf(owner)).toBe(OLD_HASH);
    expect(await revokedAt(session)).toBeNull();
    // The link still works afterwards.
    await expect(complete(token.tokenHash)).resolves.toEqual({
      userId: owner,
    });
  });

  it('lets exactly one of two concurrent completions win', async () => {
    const token = newToken();
    await store.createReplacingUnused(token);

    const results = await Promise.all([
      complete(token.tokenHash),
      complete(token.tokenHash),
    ]);

    expect(results.filter((r) => r !== null)).toEqual([{ userId }]);
  });

  it('does not deadlock when a reset completes while the same user requests a new link', async () => {
    const racer = await makeUser();
    for (let round = 0; round < 10; round += 1) {
      const live = newToken({ userId: racer });
      await store.createReplacingUnused(live);

      // Both lock the user's row and the token rows; in opposite orders,
      // Postgres would abort one of them as a deadlock.
      const outcomes = await Promise.allSettled([
        complete(live.tokenHash),
        store.createReplacingUnused(newToken({ userId: racer })),
      ]);

      expect(outcomes.map((o) => o.status)).toEqual(['fulfilled', 'fulfilled']);
    }
  });

  it("invalidates the same user's earlier unused tokens, and only theirs", async () => {
    const first = newToken();
    const otherUsers = newToken({ userId: otherUserId });
    await store.createReplacingUnused(first);
    await store.createReplacingUnused(otherUsers);

    const second = newToken({ createdAt: at(T_MID) });
    await store.createReplacingUnused(second);

    await expect(complete(first.tokenHash)).resolves.toBeNull();
    await expect(complete(otherUsers.tokenHash)).resolves.toEqual({
      userId: otherUserId,
    });
    await expect(complete(second.tokenHash)).resolves.toEqual({ userId });
  });

  it('rolls the invalidation back when the new token cannot be stored', async () => {
    const earlier = newToken();
    await store.createReplacingUnused(earlier);

    await expect(
      store.createReplacingUnused(newToken({ tokenHash: earlier.tokenHash })),
    ).rejects.toThrow();

    await expect(complete(earlier.tokenHash)).resolves.toEqual({ userId });
  });

  it('refuses a token for a user that does not exist (FK)', async () => {
    await expect(
      store.createReplacingUnused(newToken({ userId: randomUUID() })),
    ).rejects.toThrow();
  });

  it('lets the same user log in while a new link is being stored', async () => {
    const owner = await makeUser();
    let markHeld!: () => void;
    const held = new Promise<void>((resolve) => (markHeld = resolve));
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    // Pause the real transaction before its insert: it holds the lock on the
    // user's row.
    replaceInNextTransaction('passwordResetToken', (tx) => ({
      updateMany: (args: Prisma.PasswordResetTokenUpdateManyArgs) =>
        tx.passwordResetToken.updateMany(args),
      create: async (args: Prisma.PasswordResetTokenCreateArgs) => {
        markHeld();
        await released;
        return tx.passwordResetToken.create(args);
      },
    }));
    const storing = store.createReplacingUnused(newToken({ userId: owner }));

    try {
      // Not "stored": the storing transaction must still be open while the
      // login runs. That it locks the row is pinned by the race test below.
      await expect(
        Promise.race([held.then(() => 'held'), storing.then(() => 'stored')]),
      ).resolves.toBe('held');
      // A login inserts a refresh token, whose FK check locks the user's row
      // FOR KEY SHARE. If it had to wait, lock_timeout would fail the insert.
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL lock_timeout = '1s'`;
          return openSession(owner, tx);
        }),
      ).resolves.toEqual(expect.any(String));
    } finally {
      release();
      await storing;
    }
  });

  it('deletes only the tokens past their expiry, the expiry instant included', async () => {
    const live = newToken();
    const dead = newToken({ expiresAt: at('2026-11-15T09:00:00.000Z') });
    const atNow = newToken({ expiresAt: at(T_MID) });
    await store.createReplacingUnused(dead);
    await store.createReplacingUnused(atNow);
    await store.createReplacingUnused(live);

    await store.deleteExpired(at(T_MID));

    await expect(
      prisma.passwordResetToken.findUnique({
        where: { tokenHash: dead.tokenHash },
      }),
    ).resolves.toBeNull();
    await expect(
      prisma.passwordResetToken.findUnique({
        where: { tokenHash: atNow.tokenHash },
      }),
    ).resolves.toBeNull();
    await expect(
      prisma.passwordResetToken.findUnique({
        where: { tokenHash: live.tokenHash },
      }),
    ).resolves.not.toBeNull();
  });

  it('leaves exactly one usable token when two requests for the same user race', async () => {
    const racer = await makeUser();
    for (let round = 0; round < 8; round += 1) {
      const a = newToken({ userId: racer });
      const b = newToken({ userId: racer });

      await Promise.all([
        store.createReplacingUnused(a),
        store.createReplacingUnused(b),
      ]);

      const usable = await prisma.passwordResetToken.count({
        where: { userId: racer, usedAt: null, expiresAt: { gt: at(T_MID) } },
      });
      expect(usable).toBe(1);
    }
  });
});
