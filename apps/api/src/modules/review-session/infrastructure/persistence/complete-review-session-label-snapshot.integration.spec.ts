import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test, TestingModule } from '@nestjs/testing';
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

const SUFFIX = 'ls1';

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

// label-snapshot S2/S3: the REAL chain (CompleteReviewSessionUseCase, the real
// Prisma readers and the real adapter), driven by the dev seed, leaves every
// completed session with the labels the document would show at that moment.
describe('CompleteReviewSessionUseCase label snapshot (real chain, integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let storageDir: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'label-snapshot-jwt-secret-0123456789';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    storageDir = mkdtempSync(join(tmpdir(), 'sf-manager-label-snapshot-'));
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

  it('stores the session and entry labels the live rows show at completion', async () => {
    // The two template lineages are shared with other specs: take them over
    // so the seed can open and complete sessions (see seed-dev-dataset spec).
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
    const sessions = await prisma.reviewSession.findMany({
      where: {
        status: 'completed',
        performedById: { in: performers.map((u) => u.id) },
      },
    });
    expect(sessions.length).toBeGreaterThan(0);

    const profile = await prisma.organizationProfile.findFirstOrThrow();
    let withCompany = 0;
    for (const session of sessions) {
      const community = await prisma.community.findUniqueOrThrow({
        where: { id: session.communityId },
      });
      const performer = performers.find((u) => u.id === session.performedById)!;
      expect(session).toMatchObject({
        letterheadName: profile.name,
        letterheadLegalName: profile.legalName,
        letterheadTaxId: profile.taxId,
        letterheadAddress: profile.address,
        letterheadPhone: profile.phone,
        letterheadEmail: profile.email,
        letterheadLogoKey: profile.logoAssetId,
        communityName: community.name,
        performerEmail: performer.email,
      });
      if (session.performedByCompanyId) {
        withCompany += 1;
        const company = await prisma.maintenanceCompany.findUniqueOrThrow({
          where: { id: session.performedByCompanyId },
        });
        expect(session.maintenanceCompanyName).toBe(company.name);
      } else {
        expect(session.maintenanceCompanyName).toBeNull();
      }

      const entries = await prisma.elementReviewEntry.findMany({
        where: { reviewSessionId: session.id },
      });
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        const element = await prisma.inspectableElement.findUniqueOrThrow({
          where: { id: entry.inspectableElementId },
        });
        expect(entry).toMatchObject({
          elementCode: element.code,
          elementName: element.name,
          elementLocation: element.location,
        });
      }
    }
    expect(withCompany).toBeGreaterThan(0);
  });
});
