import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';

// label-snapshot S3/S4: the `add_review_session_label_snapshot` migration adds
// the frozen label columns and fills them, for sessions already completed,
// with the current values (soft-deleted rows included); drafts stay NULL. This
// runs the migration's own SQL against TEMP tables shadowing the real ones
// inside one rolled-back transaction, so no shared data is touched.
describe('ReviewSession label snapshot migration (backfill)', () => {
  let prisma: PrismaService;

  const migrationsDir = join(__dirname, '../../../../../prisma/migrations');
  const migrationDir = readdirSync(migrationsDir).find((name) =>
    name.endsWith('_add_review_session_label_snapshot'),
  );
  const statements = (): string[] =>
    readFileSync(join(migrationsDir, migrationDir!, 'migration.sql'), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('exists', () => {
    expect(migrationDir).toBeDefined();
  });

  it('fills completed sessions and their entries with the current values, soft-deleted rows included, and leaves drafts NULL', async () => {
    const rollback = new Error('rollback');
    const community = randomUUID();
    const company = randomUUID();
    const user = randomUUID();
    const element = randomUUID();
    const completedWithCompany = randomUUID();
    const completedNoCompany = randomUUID();
    const draft = randomUUID();
    const entryCompleted = randomUUID();
    const entryDraft = randomUUID();
    const completedMissingRows = randomUUID();
    const entryMissingElement = randomUUID();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "Community" (id uuid PRIMARY KEY, name text NOT NULL, "deletedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "MaintenanceCompany" (id uuid PRIMARY KEY, name text NOT NULL, "deletedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "User" (id uuid PRIMARY KEY, email text NOT NULL, "deletedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "InspectableElement" (id uuid PRIMARY KEY, code text NOT NULL, name text NOT NULL, location text NOT NULL, "deletedAt" timestamp, "deactivatedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "OrganizationProfile" (id uuid PRIMARY KEY, name text, "legalName" text, "taxId" text, address text, phone text, email text, "logoAssetId" text)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "ReviewSession" (id uuid PRIMARY KEY, "communityId" uuid NOT NULL, "performedById" uuid NOT NULL, "performedByCompanyId" uuid, status text NOT NULL)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "ElementReviewEntry" (id uuid PRIMARY KEY, "reviewSessionId" uuid NOT NULL, "inspectableElementId" uuid NOT NULL)',
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "Community" VALUES ('${community}', 'Residences North', now())`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "MaintenanceCompany" VALUES ('${company}', 'Fire Safety A', now())`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "User" VALUES ('${user}', 'ana@sf.example', now())`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "InspectableElement" VALUES ('${element}', 'CODE0000A1', 'Extinguisher #1', 'Lobby', now(), now())`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "OrganizationProfile" VALUES (gen_random_uuid(), 'SF Manager', 'SF Manager SL', 'B12345678', 'Carrer Major 1', '+34 600', 'info@sf.example', 'logos/current.png')`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "ReviewSession" VALUES
            ('${completedWithCompany}', '${community}', '${user}', '${company}', 'completed'),
            ('${completedNoCompany}', '${community}', '${user}', NULL, 'completed'),
            ('${draft}', '${community}', '${user}', '${company}', 'draft'),
            ('${completedMissingRows}', '${randomUUID()}', '${randomUUID()}', '${randomUUID()}', 'completed')`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "ElementReviewEntry" VALUES
            ('${entryCompleted}', '${completedWithCompany}', '${element}'),
            ('${entryDraft}', '${draft}', '${element}'),
            ('${entryMissingElement}', '${completedMissingRows}', '${randomUUID()}')`,
        );

        for (const statement of statements()) {
          await tx.$executeRawUnsafe(statement);
        }

        const sessions = await tx.$queryRawUnsafe<
          Array<Record<string, string | null>>
        >(
          `SELECT id, "letterheadName", "letterheadLegalName", "letterheadTaxId", "letterheadAddress",
                  "letterheadPhone", "letterheadEmail", "letterheadLogoKey", "communityName",
                  "maintenanceCompanyName", "performerEmail" FROM "ReviewSession"`,
        );
        const byId = new Map(sessions.map((row) => [row.id, row]));
        expect(byId.get(completedWithCompany)).toEqual({
          id: completedWithCompany,
          letterheadName: 'SF Manager',
          letterheadLegalName: 'SF Manager SL',
          letterheadTaxId: 'B12345678',
          letterheadAddress: 'Carrer Major 1',
          letterheadPhone: '+34 600',
          letterheadEmail: 'info@sf.example',
          letterheadLogoKey: 'logos/current.png',
          communityName: 'Residences North',
          maintenanceCompanyName: 'Fire Safety A',
          performerEmail: 'ana@sf.example',
        });
        expect(byId.get(completedNoCompany)?.maintenanceCompanyName).toBeNull();
        expect(byId.get(completedNoCompany)?.communityName).toBe(
          'Residences North',
        );
        // The temp tables carry no FKs, so the rows the real ones protect can
        // be absent: the document's fallbacks apply ('' , never NULL, for a
        // session that records a company).
        expect(byId.get(completedMissingRows)).toMatchObject({
          communityName: '',
          maintenanceCompanyName: '',
          performerEmail: '',
        });
        expect(byId.get(draft)).toEqual({
          id: draft,
          letterheadName: null,
          letterheadLegalName: null,
          letterheadTaxId: null,
          letterheadAddress: null,
          letterheadPhone: null,
          letterheadEmail: null,
          letterheadLogoKey: null,
          communityName: null,
          maintenanceCompanyName: null,
          performerEmail: null,
        });

        const entries = await tx.$queryRawUnsafe<
          Array<Record<string, string | null>>
        >(
          'SELECT id, "elementCode", "elementName", "elementLocation" FROM "ElementReviewEntry"',
        );
        const entryById = new Map(entries.map((row) => [row.id, row]));
        expect(entryById.get(entryCompleted)).toEqual({
          id: entryCompleted,
          elementCode: 'CODE0000A1',
          elementName: 'Extinguisher #1',
          elementLocation: 'Lobby',
        });
        expect(entryById.get(entryMissingElement)).toEqual({
          id: entryMissingElement,
          elementCode: null,
          elementName: null,
          elementLocation: null,
        });
        expect(entryById.get(entryDraft)).toEqual({
          id: entryDraft,
          elementCode: null,
          elementName: null,
          elementLocation: null,
        });

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('the real snapshot columns are nullable with no default', async () => {
    const rows = await prisma.$queryRaw<
      Array<{
        table_name: string;
        is_nullable: string;
        column_default: string | null;
      }>
    >`
      SELECT table_name, is_nullable, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND (
        (table_name = 'ReviewSession' AND column_name IN ('letterheadName','letterheadLegalName','letterheadTaxId','letterheadAddress','letterheadPhone','letterheadEmail','letterheadLogoKey','communityName','maintenanceCompanyName','performerEmail'))
        OR (table_name = 'ElementReviewEntry' AND column_name IN ('elementCode','elementName','elementLocation'))
      )
    `;

    expect(rows).toHaveLength(13);
    for (const row of rows) {
      expect(row.is_nullable).toBe('YES');
      expect(row.column_default).toBeNull();
    }
  });
});
