import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';

// signer-name S5: the `add_review_session_performer_name` migration adds
// `ReviewSession.performerName` and fills it, for sessions already completed,
// with the performer's current `User.fullName`; drafts stay NULL. This runs
// the migration's own SQL against TEMP tables named "User" and "ReviewSession"
// inside one rolled-back transaction (temp tables shadow the real ones for
// that connection only), so no shared data is touched.
describe('ReviewSession.performerName migration (backfill)', () => {
  let prisma: PrismaService;

  const migrationsDir = join(__dirname, '../../../../../prisma/migrations');
  const migrationDir = readdirSync(migrationsDir).find((name) =>
    name.endsWith('_add_review_session_performer_name'),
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

  it('gives completed sessions their performer name, soft-deleted performers included, and leaves drafts NULL', async () => {
    const rollback = new Error('rollback');
    const active = randomUUID();
    const deleted = randomUUID();
    const completedByActive = randomUUID();
    const completedByDeleted = randomUUID();
    const draftByActive = randomUUID();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "User" (id uuid PRIMARY KEY, "fullName" text NOT NULL, "deletedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "ReviewSession" (id uuid PRIMARY KEY, "performedById" uuid NOT NULL, status text NOT NULL)',
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "User" (id, "fullName", "deletedAt") VALUES
            ('${active}', 'Ana Garcia', NULL),
            ('${deleted}', 'Old User', now())`,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "ReviewSession" (id, "performedById", status) VALUES
            ('${completedByActive}', '${active}', 'completed'),
            ('${completedByDeleted}', '${deleted}', 'completed'),
            ('${draftByActive}', '${active}', 'draft')`,
        );

        for (const statement of statements()) {
          await tx.$executeRawUnsafe(statement);
        }

        const rows = await tx.$queryRawUnsafe<
          Array<{ id: string; performerName: string | null }>
        >('SELECT id, "performerName" FROM "ReviewSession"');
        const byId = new Map(rows.map((row) => [row.id, row.performerName]));
        expect(byId.get(completedByActive)).toBe('Ana Garcia');
        expect(byId.get(completedByDeleted)).toBe('Old User');
        expect(byId.get(draftByActive)).toBeNull();

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('the real ReviewSession.performerName column is nullable with no default', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ is_nullable: string; column_default: string | null }>
    >`
      SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'ReviewSession' AND column_name = 'performerName'
    `;

    expect(rows).toEqual([{ is_nullable: 'YES', column_default: null }]);
  });
});
