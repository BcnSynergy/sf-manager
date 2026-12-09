import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test, TestingModule } from '@nestjs/testing';
import { ReadReviewDocumentUseCase } from '../../application/use-cases/read-review-document.use-case';
import { AppModule } from '../../../../app.module';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';
import {
  DEV_DATASET,
  type DevDataset,
  type SeededFrequency,
} from '../../../../shared/seeding/dev-dataset';
import {
  resolveDevSeedDeps,
  seedDevDataset,
} from '../../../../shared/seeding/seed-dev-dataset';

jest.setTimeout(60_000);

const SUFFIX = 'ls2';

// A copy of the dev dataset with its own natural keys, so this spec never
// collides with the other specs sharing the run's database.
function buildDataset(): DevDataset {
  const upper = SUFFIX.toUpperCase();
  const community = (name: string) => `${name} ${SUFFIX}`;
  return {
    ...DEV_DATASET,
    communities: DEV_DATASET.communities.map((c) => ({
      ...c,
      name: community(c.name),
    })),
    assignments: DEV_DATASET.assignments.map((a) => ({
      ...a,
      communityName: community(a.communityName),
      userEmail: a.userEmail.replace('@', `-${SUFFIX}@`),
    })),
    elements: DEV_DATASET.elements.map((e) => ({
      ...e,
      communityName: community(e.communityName),
      name: `${e.name} ${SUFFIX}`,
    })),
    questions: DEV_DATASET.questions.map((q) => ({
      ...q,
      text: `${q.text} ${SUFFIX}`,
    })),
    sessions: DEV_DATASET.sessions.map((s) => ({
      ...s,
      performerEmail: s.performerEmail.replace('@', `-${SUFFIX}@`),
      communityName: community(s.communityName),
      entries: s.entries.map((e) => ({
        ...e,
        elementName: `${e.elementName} ${SUFFIX}`,
      })),
    })),
    companies: DEV_DATASET.companies.map((company) => ({
      ...company,
      name: `${company.name} ${SUFFIX}`,
      taxId: `${company.taxId}${upper}`,
    })),
    users: DEV_DATASET.users.map((user) => ({
      ...user,
      email: user.email.replace('@', `-${SUFFIX}@`),
      ...(user.companyTaxId !== undefined && {
        companyTaxId: `${user.companyTaxId}${upper}`,
      }),
    })),
  };
}

// label-snapshot S5: the REAL document read (Prisma adapters, dev seed) shows
// the labels frozen at completion, whatever happens to the live rows later.
describe('ReadReviewDocumentUseCase frozen labels (real chain, integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let storageDir: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'label-snapshot-jwt-secret-0123456789';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    storageDir = mkdtempSync(join(tmpdir(), 'sf-manager-document-frozen-'));
    process.env.FILE_STORAGE_DIR = storageDir;

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await moduleRef.close();
    rmSync(storageDir, { recursive: true, force: true });
  });

  it('keeps the document identical after the live rows are renamed or edited', async () => {
    for (const frequency of ['QUARTERLY', 'ANNUAL'] as SeededFrequency[]) {
      const where = { elementType: 'EXTINGUISHER' as const, frequency };
      await prisma.reviewTemplate.deleteMany({
        where: { ...where, status: 'draft' },
      });
      await prisma.reviewTemplate.updateMany({
        where: { ...where, status: 'active' },
        data: { status: 'retired' },
      });
    }
    await seedDevDataset(resolveDevSeedDeps(moduleRef), buildDataset(), () => {
      /* silent */
    });

    const performers = await prisma.user.findMany({
      where: { email: { endsWith: `-${SUFFIX}@sf-manager.example` } },
    });
    const session = await prisma.reviewSession.findFirstOrThrow({
      where: {
        status: 'completed',
        performedById: { in: performers.map((u) => u.id) },
        performedByCompanyId: { not: null },
      },
    });
    const entry = await prisma.elementReviewEntry.findFirstOrThrow({
      where: { reviewSessionId: session.id },
    });
    const useCase = moduleRef.get(ReadReviewDocumentUseCase, {
      strict: false,
    });
    const actor = {
      userId: session.performedById,
      role: 'SYSTEM_ADMIN' as const,
    };

    const before = await useCase.execute(session.id, actor);
    expect(before.communityName).toBe(session.communityName);
    expect(before.maintenanceCompanyName).toBe(session.maintenanceCompanyName);
    expect(before.performedByEmail).toBe(session.performerEmail);
    expect(before.letterhead.name).toBe(session.letterheadName);
    expect(before.letterhead.email).toBe(session.letterheadEmail);
    const entryBefore = before.entries.find(
      (e) => e.inspectableElementId === entry.inspectableElementId,
    );
    expect(entryBefore).toMatchObject({
      elementCode: entry.elementCode,
      elementName: entry.elementName,
      elementLocation: entry.elementLocation,
    });

    const profile = await prisma.organizationProfile.findFirstOrThrow();
    try {
      await prisma.community.update({
        where: { id: session.communityId },
        data: { name: 'Renamed community after completion' },
      });
      await prisma.maintenanceCompany.update({
        where: { id: session.performedByCompanyId! },
        data: { name: 'Renamed company after completion' },
      });
      await prisma.inspectableElement.update({
        where: { id: entry.inspectableElementId },
        data: {
          name: 'Renamed element after completion',
          location: 'Renamed location after completion',
          code: 'ZZRENAMED1',
        },
      });
      await prisma.user.update({
        where: { id: session.performedById },
        data: { email: `changed-${SUFFIX}@sf-manager.example` },
      });
      await prisma.organizationProfile.update({
        where: { id: profile.id },
        data: {
          name: 'Renamed letterhead',
          legalName: 'Renamed legal name',
          taxId: 'RENAMED-TAX',
          address: 'Renamed address',
          phone: '+34 000 000 000',
          email: 'renamed-letterhead@example.com',
        },
      });

      const after = await useCase.execute(session.id, actor);

      expect(after).toEqual(before);
    } finally {
      await prisma.organizationProfile.update({
        where: { id: profile.id },
        data: {
          name: profile.name,
          legalName: profile.legalName,
          taxId: profile.taxId,
          address: profile.address,
          phone: profile.phone,
          email: profile.email,
        },
      });
    }
  });
});
