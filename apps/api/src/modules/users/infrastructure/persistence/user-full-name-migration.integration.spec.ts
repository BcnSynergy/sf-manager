import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../../../../shared/infrastructure/persistence/prisma.service';

// signer-name S3: the `add_user_full_name` migration adds `User.fullName`,
// fills every existing row with the part of the email before the "@" and
// then makes the column NOT NULL. This runs the migration's own SQL against a
// TEMP table named "User" inside one rolled-back transaction (a temp table
// shadows the real one for that connection only), so no shared data is
// touched and the real schema is left alone.
describe('User.fullName migration (backfill)', () => {
  let prisma: PrismaService;

  const migrationsDir = join(__dirname, '../../../../../prisma/migrations');
  const migrationDir = readdirSync(migrationsDir).find((name) =>
    name.endsWith('_add_user_full_name'),
  );
  // EN-292: the whole file runs as one PL/pgSQL block, never split on `;`,
  // so a `;` inside a string or a function body cannot break it.
  const migrationAsOneStatement = (): string => {
    if (migrationDir === undefined) {
      throw new Error('add_user_full_name migration folder not found');
    }
    const sql = readFileSync(
      join(migrationsDir, migrationDir, 'migration.sql'),
      'utf8',
    );
    return `DO $migration$ BEGIN\n${sql}\nEND $migration$`;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('finds the add_user_full_name migration folder', () => {
    expect(migrationDir).toBeDefined();
  });

  it('backfills each existing user from the email local part, soft-deleted rows included, then enforces NOT NULL', async () => {
    const rollback = new Error('rollback');
    const active = randomUUID();
    const deleted = randomUUID();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE "User" (id uuid PRIMARY KEY, email text NOT NULL, "deletedAt" timestamp)',
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "User" (id, email, "deletedAt") VALUES
            ('${active}', 'ana.garcia@example.com', NULL),
            ('${deleted}', 'old-user@example.com', now())`,
        );

        await tx.$executeRawUnsafe(migrationAsOneStatement());

        const rows = await tx.$queryRawUnsafe<
          Array<{ id: string; fullName: string }>
        >('SELECT id, "fullName" FROM "User" ORDER BY email');
        expect(rows).toEqual([
          { id: active, fullName: 'ana.garcia' },
          { id: deleted, fullName: 'old-user' },
        ]);

        const column = await tx.$queryRawUnsafe<Array<{ is_nullable: string }>>(
          `SELECT is_nullable FROM information_schema.columns
           WHERE table_name = 'User' AND column_name = 'fullName'
             AND table_schema LIKE 'pg_temp%'`,
        );
        expect(column).toEqual([{ is_nullable: 'NO' }]);

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('the real User.fullName column is NOT NULL with no default', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ is_nullable: string; column_default: string | null }>
    >`
      SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'User' AND column_name = 'fullName'
    `;

    expect(rows).toEqual([{ is_nullable: 'NO', column_default: null }]);
  });
});
