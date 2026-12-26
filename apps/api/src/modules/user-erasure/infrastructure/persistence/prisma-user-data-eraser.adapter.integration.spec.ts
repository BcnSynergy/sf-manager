import 'dotenv/config';
import { randomInt, randomUUID } from 'node:crypto';
import { UuidV7IdGenerator } from '../../../../shared/infrastructure/id/uuid-v7.id-generator';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import { PrismaUserRepository } from '../../../users/infrastructure/persistence/prisma-user.repository';
import { PrismaUserDataEraser } from './prisma-user-data-eraser.adapter';

const ids = new UuidV7IdGenerator();
const NOW = new Date('2026-12-26T10:00:00Z');
const FUTURE = new Date('2027-12-26T10:00:00Z');

// TD-63 against a real Postgres (hermetic database per run).
describe('PrismaUserDataEraser (integration)', () => {
  let prisma: PrismaService;
  let otherPrisma: PrismaService;
  let eraser: PrismaUserDataEraser;
  let users: PrismaUserRepository;
  let communityId: string;
  let templateId: string;
  let elementId: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    otherPrisma = new PrismaService();
    await prisma.$connect();
    await otherPrisma.$connect();
    eraser = new PrismaUserDataEraser(prisma);
    users = new PrismaUserRepository(prisma);

    communityId = ids.generate();
    await prisma.community.create({
      data: {
        id: communityId,
        name: `erase-${randomUUID()}`,
        address: 'Carrer Major 1, Girona',
        locale: 'ca',
      },
    });
    // Retired with a random version: outside the "one active, one draft per
    // lineage" rules the other suites of the shared run database rely on.
    templateId = ids.generate();
    await prisma.reviewTemplate.create({
      data: {
        id: templateId,
        elementType: 'EXTINGUISHER',
        frequency: 'QUARTERLY',
        name: `erase-${randomUUID()}`,
        version: randomInt(-2_000_000, -1),
        status: 'retired',
        draftQuestionIds: [],
      },
    });
    elementId = ids.generate();
    await prisma.inspectableElement.create({
      data: {
        id: elementId,
        communityId,
        elementType: 'EXTINGUISHER',
        name: 'Extinguisher',
        location: 'Ground floor',
        installedAt: NOW,
        code: randomUUID().slice(0, 8),
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await otherPrisma.$disconnect();
  });

  const addSession = async (
    performedById: string,
    completed: boolean,
  ): Promise<{ id: string; photoKey: string }> => {
    const id = ids.generate();
    await prisma.reviewSession.create({
      data: {
        id,
        communityId,
        templateId,
        performedById,
        status: completed ? 'completed' : 'draft',
        ...(completed && {
          completedAt: NOW,
          signatureStorageKey: `review-signatures/${id}.png`,
          performerName: 'Ana Garcia',
          performerEmail: 'ana@example.com',
        }),
      },
    });
    const photoId = ids.generate();
    const photoKey = `review-photos/${photoId}.jpg`;
    await prisma.reviewPhoto.create({
      data: {
        id: photoId,
        reviewSessionId: id,
        inspectableElementId: elementId,
        storageKey: photoKey,
        sizeBytes: 1,
      },
    });
    return { id, photoKey };
  };

  // A user with one of everything an erasure touches or must keep.
  const createUserWithData = async (deletedAt: Date | null) => {
    const id = ids.generate();
    const email = `erase-${randomUUID()}@example.com`;
    await prisma.user.create({
      data: {
        id,
        email,
        fullName: 'Ana Garcia',
        passwordHash: 'argon2id$hash',
        role: 'MAINTENANCE_TECHNICIAN',
        deletedAt,
      },
    });
    const signatureKey = `signatures/${id}.png`;
    await prisma.reviewerSignature.create({
      data: { userId: id, storageKey: signatureKey, updatedAt: NOW },
    });
    await prisma.refreshToken.create({
      data: {
        id: ids.generate(),
        tokenHash: randomUUID(),
        familyId: ids.generate(),
        userId: id,
        createdAt: NOW,
        expiresAt: FUTURE,
        familyExpiresAt: FUTURE,
      },
    });
    await prisma.passwordResetToken.create({
      data: {
        id: ids.generate(),
        userId: id,
        tokenHash: randomUUID(),
        expiresAt: FUTURE,
        createdAt: NOW,
      },
    });
    const draft = await addSession(id, false);
    const completed = await addSession(id, true);
    return { id, email, signatureKey, draft, completed };
  };

  // Everything stored about a user, to compare before and after.
  const snapshot = async (userId: string) => ({
    user: await prisma.user.findUnique({ where: { id: userId } }),
    signature: await prisma.reviewerSignature.findUnique({ where: { userId } }),
    refreshTokens: await prisma.refreshToken.findMany({ where: { userId } }),
    resetTokens: await prisma.passwordResetToken.findMany({
      where: { userId },
    }),
    sessions: await prisma.reviewSession.findMany({
      where: { performedById: userId },
      orderBy: { id: 'asc' },
    }),
  });

  it('anonymizes the row, deletes the signature, tokens and drafts, and returns the files to delete', async () => {
    const deletedAt = new Date('2026-01-01T00:00:00Z');
    const target = await createUserWithData(deletedAt);

    const files = await eraser.erase(target.id, NOW);

    expect([...(files ?? [])].sort()).toEqual(
      [target.signatureKey, target.draft.photoKey].sort(),
    );
    const after = await snapshot(target.id);
    expect(after.user).toMatchObject({
      email: `erased-${target.id}@erased.invalid`,
      fullName: 'Erased user',
      passwordHash: '',
      role: 'MAINTENANCE_TECHNICIAN',
      deletedAt,
      erasedAt: NOW,
    });
    expect(after.signature).toBeNull();
    expect(after.refreshTokens).toEqual([]);
    expect(after.resetTokens).toEqual([]);
    expect(after.sessions.map((session) => session.id)).toEqual([
      target.completed.id,
    ]);
    await expect(
      prisma.reviewPhoto.count({
        where: { reviewSessionId: target.draft.id },
      }),
    ).resolves.toBe(0);
  });

  it('leaves a completed review and its photos exactly as they were', async () => {
    const target = await createUserWithData(NOW);
    const read = () =>
      Promise.all([
        prisma.reviewSession.findUnique({ where: { id: target.completed.id } }),
        prisma.reviewPhoto.findMany({
          where: { reviewSessionId: target.completed.id },
        }),
      ]);
    const before = await read();

    await eraser.erase(target.id, NOW);

    await expect(read()).resolves.toEqual(before);
  });

  it('changes nothing of another deactivated user', async () => {
    const target = await createUserWithData(NOW);
    const other = await createUserWithData(NOW);
    const before = await snapshot(other.id);

    await eraser.erase(target.id, NOW);

    await expect(snapshot(other.id)).resolves.toEqual(before);
  });

  it('refuses an active user and changes nothing', async () => {
    const target = await createUserWithData(null);
    const before = await snapshot(target.id);

    await expect(eraser.erase(target.id, NOW)).resolves.toBeNull();

    await expect(snapshot(target.id)).resolves.toEqual(before);
  });

  it('refuses an unknown user', async () => {
    await expect(eraser.erase(ids.generate(), NOW)).resolves.toBeNull();
  });

  it('refuses a second erasure and keeps the first date', async () => {
    const target = await createUserWithData(NOW);
    await eraser.erase(target.id, NOW);

    await expect(eraser.erase(target.id, FUTURE)).resolves.toBeNull();

    const after = await snapshot(target.id);
    expect(after.user?.erasedAt).toEqual(NOW);
  });

  it('lets exactly one of two concurrent erasures win', async () => {
    const target = await createUserWithData(NOW);

    const results = await Promise.all([
      eraser.erase(target.id, NOW),
      new PrismaUserDataEraser(otherPrisma).erase(target.id, NOW),
    ]);

    expect(results.filter((files) => files === null)).toHaveLength(1);
    expect(results.find((files) => files !== null)).toHaveLength(2);
  });

  it('changes nothing when a step fails', async () => {
    const target = await createUserWithData(NOW);
    const before = await snapshot(target.id);
    // Fails at the drafts, after the user, token and signature writes.
    const failing = prisma.$extends({
      query: {
        reviewSession: {
          findMany: () => Promise.reject(new Error('connection lost')),
        },
      },
    }) as unknown as PrismaService;

    await expect(
      new PrismaUserDataEraser(failing).erase(target.id, NOW),
    ).rejects.toThrow('connection lost');

    await expect(snapshot(target.id)).resolves.toEqual(before);
  });

  it('frees the email for a new account and leaves the deactivated list', async () => {
    const target = await createUserWithData(NOW);
    const listedIds = async () =>
      (await users.findDeactivated()).map((user) => user.id);
    await expect(listedIds()).resolves.toContain(target.id);

    await eraser.erase(target.id, NOW);

    await expect(listedIds()).resolves.not.toContain(target.id);
    await expect(
      users.findByEmailIncludingDeleted(target.email),
    ).resolves.toBeNull();
  });
});
