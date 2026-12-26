import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import * as argon2 from 'argon2';
import request from 'supertest';
import { App } from 'supertest/types';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { LOGIN_FAILURE_LIMITER } from '../src/modules/auth/application/ports/login-failure-limiter.port';
import { InMemoryLoginFailureLimiter } from '../src/modules/auth/application/use-cases/testing/in-memory-login-failure-limiter';
import { getLoginEmailRateLimitConfig } from '../src/modules/auth/infrastructure/config/login-rate-limit.config';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/persistence/prisma.service';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../src/modules/users/application/ports/user.repository.port';
import {
  TOKEN_DENYLIST,
  type TokenDenylist,
} from '../src/modules/auth/application/ports/token-denylist.port';
import { REFRESH_TOKEN_STORE } from '../src/modules/auth/application/ports/refresh-token-store.port';
import { InMemoryRefreshTokenStore } from '../src/modules/auth/application/services/testing/in-memory-refresh-token-store';
import { User } from '../src/modules/users/domain/user.entity';
import type { Role } from '../src/modules/users/domain/role';
import {
  MAINTENANCE_COMPANY_LOOKUP,
  type MaintenanceCompanyLookup,
} from '../src/modules/users/application/ports/maintenance-company-lookup.port';
import type { ManagerCapability } from '../src/modules/users/domain/manager-capability';
import { TransactionConflictError } from '../src/modules/users/domain/errors/transaction-conflict.error';
import {
  USER_DATA_ERASER,
  type UserDataEraser,
} from '../src/modules/user-erasure/application/ports/user-data-eraser.port';
// design.md Testing Strategy (E2E row) + tasks.md 8.1: reuse the SAME
// in-memory fake the four use-case unit specs already exercise (PR 5),
// rather than hand-rolling a second one for this suite. tasks.md 8.2 pins
// this fake's findAll() soft-delete-exclusion parity with
// PrismaUserRepository at the unit level
// (in-memory-user.repository.spec.ts) — reusing it here means this e2e
// suite's "soft-deleted excluded" scenario is exercised against the exact
// same filter logic that unit test already guards.
import { InMemoryUserRepository } from '../src/modules/users/application/use-cases/testing/in-memory-user.repository';

// design.md Testing Strategy (E2E row): hermetic, no test DB — mirrors
// test/auth.e2e-spec.ts's setup (USER_REPOSITORY / TOKEN_DENYLIST overridden
// with in-memory doubles; PrismaService stubbed only so nothing tries to
// open a real DB connection via the @Global() PrismaModule).
class InMemoryTokenDenylist implements TokenDenylist {
  private readonly revokedJtis = new Set<string>();

  isRevoked(jti: string): Promise<boolean> {
    return Promise.resolve(this.revokedJtis.has(jti));
  }

  revoke(jti: string): Promise<void> {
    this.revokedJtis.add(jti);
    return Promise.resolve();
  }

  deleteExpired(): Promise<void> {
    return Promise.resolve();
  }
}

// maintenance-company design.md Decision 4: mirrors InMemoryUserRepository's
// role here — a hermetic double for the one-question MAINTENANCE_COMPANY_LOOKUP
// port, so tests that PATCH a maintenance-side role (and therefore hit
// UpdateUserUseCase's resulting-state existsActive() check, tasks.md 8.x)
// don't need a real Prisma-backed MaintenanceCompany table.
class InMemoryMaintenanceCompanyLookup implements MaintenanceCompanyLookup {
  constructor(private readonly liveCompanyIds: ReadonlySet<string>) {}

  existsActive(id: string): Promise<boolean> {
    return Promise.resolve(this.liveCompanyIds.has(id));
  }
}

// TD-63: which users can be erased; what an erasure writes is covered by
// prisma-user-data-eraser.adapter.integration.spec.ts against a real Postgres.
class FakeUserDataEraser implements UserDataEraser {
  readonly erasedIds: string[] = [];
  failNext: Error | null = null;

  constructor(private readonly users: InMemoryUserRepository) {}

  erase(userId: string): Promise<string[] | null> {
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      return Promise.reject(error);
    }
    if (
      !this.users.storedUser(userId)?.isDeleted ||
      this.erasedIds.includes(userId)
    ) {
      return Promise.resolve(null);
    }
    this.erasedIds.push(userId);
    return Promise.resolve([]);
  }
}

const DEFAULT_PASSWORD = 'correct-horse-battery-staple';

async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

interface SeedUserInput {
  id: string;
  email: string;
  role: Role;
  password?: string;
  deletedAt?: Date | null;
  maintenanceCompanyId?: string | null;
  managerCapabilities?: ManagerCapability[];
}

async function buildSeedUser(input: SeedUserInput): Promise<User> {
  const now = new Date();
  return new User({
    fullName: 'Test User',
    id: input.id,
    email: input.email,
    passwordHash: await hashPassword(input.password ?? DEFAULT_PASSWORD),
    role: input.role,
    createdAt: now,
    updatedAt: now,
    deletedAt: input.deletedAt ?? null,
    maintenanceCompanyId: input.maintenanceCompanyId ?? null,
    managerCapabilities: input.managerCapabilities ?? [],
  });
}

// Builds a fully isolated Nest app + in-memory UserRepository per test
// group, so mutation-heavy scenarios (last-admin lockout, soft-delete) never
// leak state into unrelated tests (design.md Decision 3's countActiveByRole
// is a GLOBAL count, exactly the isolation problem PR 6's integration test
// hit for the same reason — see apply-progress PR 6 notes).
async function buildApp(
  seedUsers: User[],
  liveCompanyIds: string[] = [],
): Promise<{
  app: INestApplication<App>;
  userRepository: UserRepository;
  eraser: FakeUserDataEraser;
}> {
  const userRepository = new InMemoryUserRepository();
  for (const user of seedUsers) {
    userRepository.seed(user);
  }
  const eraser = new FakeUserDataEraser(userRepository);
  const tokenDenylist = new InMemoryTokenDenylist();
  const companyLookup = new InMemoryMaintenanceCompanyLookup(
    new Set(liveCompanyIds),
  );

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(USER_REPOSITORY)
    .useValue(userRepository)
    .overrideProvider(USER_DATA_ERASER)
    .useValue(eraser)
    .overrideProvider(TOKEN_DENYLIST)
    .useValue(tokenDenylist)
    .overrideProvider(REFRESH_TOKEN_STORE)
    .useFactory({ factory: () => new InMemoryRefreshTokenStore() })
    .overrideProvider(MAINTENANCE_COMPANY_LOOKUP)
    .useValue(companyLookup)
    .overrideProvider(ThrottlerStorage)
    .useFactory({ factory: () => new ThrottlerStorageService() })
    .overrideProvider(LOGIN_FAILURE_LIMITER)
    .useFactory({
      factory: () =>
        new InMemoryLoginFailureLimiter(getLoginEmailRateLimitConfig()),
    })
    .overrideProvider(PrismaService)
    .useValue({
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    })
    .compile();

  const app: INestApplication<App> = moduleFixture.createNestApplication();
  app.use(cookieParser());
  app.enableCors({ origin: 'http://localhost:5173', credentials: true });
  await app.init();

  return { app, userRepository, eraser };
}

async function loginAgent(
  app: INestApplication<App>,
  email: string,
  password = DEFAULT_PASSWORD,
) {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/auth/login').send({ email, password }).expect(200);
  return agent;
}

// uuid-path-validation branch: every user id seeded in this file is a
// well-formed UUID (00000000-0000-7000-8000-000000000NNN), not a
// human-readable placeholder like the old 'guard-admin-id' — :id is
// validated as a UUID (INVALID_USER_ID) below, and most of these ids are
// used as real, successful /users/:id path targets throughout this file,
// not just "not found" placeholders. The one deliberate exception is the
// "update targets a non-existent user" case, which uses a well-formed but
// never-seeded UUID so its 404 assertion still exercises a real "not
// found" lookup.
describe('Users (e2e)', () => {
  beforeAll(() => {
    // getAuthConfig() (auth.config.ts) runs at module-compile time once
    // AuthModule is part of the graph — must be set before the first
    // Test.createTestingModule(...).compile() call below.
    process.env.JWT_SECRET = 'e2e-test-jwt-secret-0123456789abcdef';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    process.env.JWT_EXPIRES_IN = '2h';
  });

  describe('Admin CRUD happy paths + validation (tasks.md 8.3)', () => {
    let app: INestApplication<App>;
    const adminId = '00000000-0000-7000-8000-000000000032';
    const adminEmail = 'crud-admin@example.com';
    const existingEmail = 'existing@example.com';
    const existingId = '00000000-0000-7000-8000-000000000035';
    // EN-292: the full name test renames its own user, so no other case
    // depends on running before or after it.
    const renamedUserId = '00000000-0000-7000-8000-000000000039';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: adminId,
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const existing = await buildSeedUser({
        id: existingId,
        email: existingEmail,
        role: 'MANAGER',
      });
      const renamedUser = await buildSeedUser({
        id: renamedUserId,
        email: 'full-name-target@example.com',
        role: 'MANAGER',
      });
      ({ app } = await buildApp([admin, existing, renamedUser]));
    });

    afterAll(async () => {
      await app.close();
    });

    it('creates a user and never returns the password hash (spec: Admin creates a user)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/users')
        .send({
          email: 'new-user@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(201);

      expect(response.body).toMatchObject({
        email: 'new-user@example.com',
        fullName: 'Test User',
        role: 'MANAGER',
      });
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(response.body).not.toHaveProperty('password');
    });

    it('rejects a duplicate email with 409 (spec: Duplicate email rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/users')
        .send({
          email: existingEmail,
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(409);

      // spec: "409 responses carry a machine-readable cause" / "Duplicate-email
      // 409 is distinguishable from last-admin 409" — code is additive, the
      // existing fields are unchanged in shape.
      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'EMAIL_ALREADY_IN_USE',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );
    });

    it('rejects a weak password with 400 before any user is created (spec: Weak password rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post('/users')
        .send({
          email: 'weak-pw@example.com',
          fullName: 'Test User',
          password: 'short1',
          role: 'MANAGER',
        })
        .expect(400);

      const listResponse = await agent.get('/users').expect(200);
      expect(
        (listResponse.body as Array<{ email: string }>).some(
          (user) => user.email === 'weak-pw@example.com',
        ),
      ).toBe(false);
    });

    it('rejects a create without a full name, or with a blank one, with 400 and creates no user (spec: Create requires a full name)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post('/users')
        .send({
          email: 'no-name@example.com',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(400);
      await agent
        .post('/users')
        .send({
          email: 'no-name@example.com',
          fullName: '   ',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(400);

      const listResponse = await agent.get('/users').expect(200);
      expect(
        (listResponse.body as Array<{ email: string }>).some(
          (user) => user.email === 'no-name@example.com',
        ),
      ).toBe(false);
    });

    it('lists users without password hashes (spec: Admin lists users)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent.get('/users').expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect((response.body as unknown[]).length).toBeGreaterThan(0);
      (response.body as Array<Record<string, unknown>>).forEach((user) => {
        expect(user).not.toHaveProperty('passwordHash');
      });
    });

    it("updates a user's email (spec: Admin updates a user's email)", async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch(`/users/${existingId}`)
        .send({ email: 'renamed@example.com' })
        .expect(200);

      expect(response.body).toMatchObject({
        id: existingId,
        email: 'renamed@example.com',
      });
    });

    it("updates only a user's full name and lists it (spec: Admin updates a user's full name)", async () => {
      const agent = await loginAgent(app, adminEmail);
      const userId = renamedUserId;
      type Listed = {
        id: string;
        email: string;
        role: string;
        fullName: string;
      };
      const listed = async (): Promise<Listed | undefined> =>
        ((await agent.get('/users').expect(200)).body as Listed[]).find(
          (user) => user.id === userId,
        );
      const before = await listed();

      const response = await agent
        .patch(`/users/${userId}`)
        .send({ fullName: ' Grace Hopper ' })
        .expect(200);

      expect(response.body).toMatchObject({
        id: userId,
        fullName: 'Grace Hopper',
      });
      // Only the name changed (spec: email and role stay as they were).
      expect(await listed()).toMatchObject({
        fullName: 'Grace Hopper',
        email: before?.email,
        role: before?.role,
      });

      // A blank name is rejected and stores nothing.
      await agent
        .patch(`/users/${userId}`)
        .send({ fullName: '  ' })
        .expect(400);
      expect((await listed())?.fullName).toBe('Grace Hopper');
    });

    it('returns 404 when updating a non-existent user (spec: Update targets a non-existent user)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .patch('/users/00000000-0000-7000-8000-000000000031')
        .send({ email: 'ghost@example.com' })
        .expect(404);
    });

    // uuid-path-validation branch: :id is validated as a UUID
    // (INVALID_USER_ID), on every route that takes it, matching the
    // :elementId / :communityId pattern (commits dbdc07b, 01c9ac8).
    it('rejects a malformed id on PATCH /users/:id with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch('/users/not-a-uuid')
        .send({ email: 'ghost@example.com' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_USER_ID',
      });
    });

    it('rejects a malformed id on DELETE /users/:id with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent.delete('/users/not-a-uuid').expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_USER_ID',
      });
    });

    it('deactivates a user via soft delete (spec: Admin deactivates a user)', async () => {
      const agent = await loginAgent(app, adminEmail);
      const created = await agent
        .post('/users')
        .send({
          email: 'to-deactivate@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(201);

      await agent
        .delete(`/users/${(created.body as { id: string }).id}`)
        .expect(204);
    });
  });

  describe('Anonymous and non-admin access control (tasks.md 8.4, authorization spec)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'guard-admin@example.com';
    const nonAdminEmail = 'guard-manager@example.com';
    let targetUserId: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000028',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const nonAdmin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000024',
        email: nonAdminEmail,
        role: 'MANAGER',
      });
      const target = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000025',
        email: 'guard-target@example.com',
        role: 'MANAGER',
      });
      targetUserId = target.id;
      ({ app } = await buildApp([admin, nonAdmin, target]));
    });

    afterAll(async () => {
      await app.close();
    });

    // authorization spec: "Unauthenticated caller is rejected before role
    // check" — 401 on every /users route, no session cookie at all.
    it.each([
      ['POST', '/users'],
      ['GET', '/users'],
      ['PATCH', `/users/00000000-0000-7000-8000-000000000025`],
      ['DELETE', `/users/00000000-0000-7000-8000-000000000025`],
    ] as const)('anonymous %s %s -> 401', async (method, path) => {
      const req = request(app.getHttpServer());
      const response =
        method === 'POST'
          ? await req
              .post(path)
              .send({ email: 'x@example.com', password: 'x', role: 'MANAGER' })
          : method === 'GET'
            ? await req.get(path)
            : method === 'PATCH'
              ? await req.patch(path).send({ email: 'x@example.com' })
              : await req.delete(path);

      expect(response.status).toBe(401);
    });

    // uuid-path-validation branch: guards run before param pipes, so an
    // unauthenticated request with a malformed :id still gets 401, never
    // the 400 that a would-be INVALID_USER_ID pipe error would produce
    // for an authenticated caller (mirrors inspectable-element.e2e-spec.ts
    // commit 01c9ac8).
    it('anonymous PATCH /users/not-a-uuid -> 401, not 400', async () => {
      const req = request(app.getHttpServer());
      const response = await req
        .patch('/users/not-a-uuid')
        .send({ email: 'x@example.com' });
      expect(response.status).toBe(401);
    });

    // authorization spec: "Non-admin role is rejected" — 403 on every
    // /users route for an authenticated non-SYSTEM_ADMIN caller.
    it('non-admin caller -> 403 on POST /users (spec: Non-admin caller rejected)', async () => {
      const agent = await loginAgent(app, nonAdminEmail);
      await agent
        .post('/users')
        .send({
          email: 'blocked@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
        })
        .expect(403);
    });

    it('non-admin caller -> 403 on GET /users (spec: Non-admin caller rejected)', async () => {
      const agent = await loginAgent(app, nonAdminEmail);
      await agent.get('/users').expect(403);
    });

    it('non-admin caller -> 403 on PATCH /users/:id', async () => {
      const agent = await loginAgent(app, nonAdminEmail);
      await agent
        .patch(`/users/${targetUserId}`)
        .send({ email: 'blocked@example.com' })
        .expect(403);
    });

    it('non-admin caller -> 403 on DELETE /users/:id', async () => {
      const agent = await loginAgent(app, nonAdminEmail);
      await agent.delete(`/users/${targetUserId}`).expect(403);
    });

    it('SYSTEM_ADMIN is permitted through the guard (authorization spec: SYSTEM_ADMIN is permitted)', async () => {
      const agent = await loginAgent(app, adminEmail);
      await agent.get('/users').expect(200);
    });
  });

  describe('Last-Admin Lockout (tasks.md 8.5, spec: Last-Admin Lockout)', () => {
    it('rejects deactivating the sole active SYSTEM_ADMIN, state unchanged', async () => {
      const soleAdmin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000033',
        email: 'sole-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const { app } = await buildApp([soleAdmin]);

      try {
        const agent = await loginAgent(app, 'sole-admin@example.com');

        const response = await agent
          .delete(`/users/${soleAdmin.id}`)
          .expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          error: 'Conflict',
          code: 'LAST_SYSTEM_ADMIN',
        });
        expect(typeof (response.body as { message: unknown }).message).toBe(
          'string',
        );

        const list = await agent.get('/users').expect(200);
        expect(
          (list.body as Array<{ id: string }>).some(
            (user) => user.id === soleAdmin.id,
          ),
        ).toBe(true);
      } finally {
        await app.close();
      }
    });

    it('rejects demoting the sole active SYSTEM_ADMIN away from that role, role unchanged', async () => {
      const soleAdmin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000008',
        email: 'sole-admin-demote@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const { app } = await buildApp([soleAdmin]);

      try {
        const agent = await loginAgent(app, 'sole-admin-demote@example.com');

        const response = await agent
          .patch(`/users/${soleAdmin.id}`)
          .send({ role: 'MANAGER' })
          .expect(409);

        expect(response.body).toMatchObject({
          statusCode: 409,
          error: 'Conflict',
          code: 'LAST_SYSTEM_ADMIN',
        });
        expect(typeof (response.body as { message: unknown }).message).toBe(
          'string',
        );

        const list = await agent.get('/users').expect(200);
        const found = (list.body as Array<{ id: string; role: string }>).find(
          (user) => user.id === soleAdmin.id,
        );
        expect(found?.role).toBe('SYSTEM_ADMIN');
      } finally {
        await app.close();
      }
    });

    it('allows deactivating one of two active SYSTEM_ADMIN users (spec: others remain is allowed)', async () => {
      const admin1 = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000036',
        email: 'two-admin-1@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const admin2 = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000037',
        email: 'two-admin-2@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const { app } = await buildApp([admin1, admin2]);

      try {
        const agent = await loginAgent(app, 'two-admin-1@example.com');

        await agent.delete(`/users/${admin2.id}`).expect(204);

        const list = await agent.get('/users').expect(200);
        expect(
          (list.body as Array<{ id: string }>).some(
            (user) => user.id === admin2.id,
          ),
        ).toBe(false);
      } finally {
        await app.close();
      }
    });
  });

  describe('Soft-delete list exclusion (tasks.md 8.6)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'softdelete-admin@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000014',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const target = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000009',
        email: 'softdelete-target@example.com',
        role: 'MANAGER',
      });
      ({ app } = await buildApp([admin, target]));
    });

    afterAll(async () => {
      await app.close();
    });

    it('DELETE /users/:id then GET /users no longer lists that user', async () => {
      const agent = await loginAgent(app, adminEmail);

      const beforeDelete = await agent.get('/users').expect(200);
      expect(
        (beforeDelete.body as Array<{ id: string }>).some(
          (user) => user.id === '00000000-0000-7000-8000-000000000009',
        ),
      ).toBe(true);

      await agent
        .delete('/users/00000000-0000-7000-8000-000000000009')
        .expect(204);

      const afterDelete = await agent.get('/users').expect(200);
      expect(
        (afterDelete.body as Array<{ id: string }>).some(
          (user) => user.id === '00000000-0000-7000-8000-000000000009',
        ),
      ).toBe(false);
    });
  });

  // maintenance-company design.md Decision 5 + spec.md "Update User" /
  // "Grandfathered Maintenance-Role Users" (OQ2): a PATCH that transitions
  // between two maintenance-side roles without re-supplying
  // maintenanceCompanyId must succeed, inheriting the existing company —
  // updateUserSchema's `.superRefine` must not reject this at the HTTP
  // layer before UpdateUserUseCase's resulting-state check ever runs.
  describe('Maintenance-role update inherits company (maintenance-company design.md Decision 5)', () => {
    it('PATCH role between two maintenance roles without maintenanceCompanyId in the body succeeds, company inherited', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000029',
        email: 'maint-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000015',
        email: 'maint-technician@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: 'company-1',
      });
      const { app } = await buildApp([admin, technician], ['company-1']);

      try {
        const agent = await loginAgent(app, 'maint-admin@example.com');

        const response = await agent
          .patch(`/users/${technician.id}`)
          .send({ role: 'MAINTENANCE_COMPANY_MANAGER' })
          .expect(200);

        expect(response.body).toMatchObject({
          id: technician.id,
          role: 'MAINTENANCE_COMPANY_MANAGER',
          maintenanceCompanyId: 'company-1',
        });
      } finally {
        await app.close();
      }
    });
  });

  // maintenance-company design.md Decision 5, spec.md "Create User" /
  // "Update User" — tasks.md 13.1 (shapes 1-3, correct codes).
  //
  // Reachability note (verified against the shared Zod schema and
  // UsersController's error mapping, not assumed): shapes 1 (REQUIRED) and
  // 2 (NOT_ALLOWED) are decided by `createUserSchema`/`updateUserSchema`'s
  // `.superRefine` at the ZodValidationPipe layer whenever the payload
  // alone makes the violation decidable — POST always (role is mandatory),
  // PATCH only when `role` is itself present in the body. These 3
  // combinations were originally found to reject with a plain 400 (Zod
  // issues as `message`, no `code`) BEFORE the controller/use case ever
  // ran — `UserCodedZodValidationPipe` (renamed from
  // `MaintenanceCompanyZodValidationPipe`, review-history-manager-capability/
  // design.md Decision 6) closes that gap by reading the schema's own
  // `params.userErrorCode` tag (renamed from `maintenanceCompanyCode`) and
  // attaching the matching `code` before the pipe throws, so these 3
  // combinations now
  // carry the same `code` the domain-policy path already produced for the
  // schema-undecidable shapes. The domain-policy `code` mapping
  // (`UsersController.mapMaintenanceCompanyError`) remains the sole
  // authority for the payload shapes the schema cannot decide alone: (a)
  // PATCH's REQUIRED direction, deliberately unchecked by the schema
  // (update-user.schema.ts's header comment) — resulting-state-dependent,
  // decided only by `UpdateUserUseCase`; (b) a PATCH that supplies
  // `maintenanceCompanyId` without `role` in the same body, judged against
  // the user's EXISTING role. Shape 3 (NOT_FOUND) is never schema-decidable
  // (liveness is not a shape/format rule) and is always reachable on both
  // POST and PATCH.
  describe('Maintenance-company assignment shapes 1-3 (design.md Decision 5, spec.md Create/Update User) — tasks.md 13.1', () => {
    let app: INestApplication<App>;
    let userRepository: UserRepository;
    const adminEmail = 'shapes-admin@example.com';
    const LIVE_COMPANY = 'shapes-live-company';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000026',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000021',
        email: 'shapes-manager@example.com',
        role: 'MANAGER',
      });
      const technician = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000010',
        email: 'shapes-technician@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: LIVE_COMPANY,
      });
      ({ app, userRepository } = await buildApp(
        [admin, manager, technician],
        [LIVE_COMPANY],
      ));
    });

    afterAll(async () => {
      await app.close();
    });

    it('POST with a maintenance role and no maintenanceCompanyId is rejected with code MAINTENANCE_COMPANY_REQUIRED and creates no user (spec: Missing company for a maintenance role rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/users')
        .send({
          email: 'shape1-create@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MAINTENANCE_TECHNICIAN',
        })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_REQUIRED',
      });
      const created = await userRepository.findByEmail(
        'shape1-create@example.com',
      );
      expect(created).toBeNull();
    });

    it('POST with a non-maintenance role and a maintenanceCompanyId is rejected with code MAINTENANCE_COMPANY_NOT_ALLOWED and creates no user (spec: Company id rejected for a non-maintenance role)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/users')
        .send({
          email: 'shape2-create@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MANAGER',
          maintenanceCompanyId: LIVE_COMPANY,
        })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      });
      const created = await userRepository.findByEmail(
        'shape2-create@example.com',
      );
      expect(created).toBeNull();
    });

    it('POST with a maintenance role and an unknown/soft-deleted maintenanceCompanyId is rejected with code MAINTENANCE_COMPANY_NOT_FOUND (spec: Nonexistent or soft-deleted company rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/users')
        .send({
          email: 'shape3-create@example.com',
          fullName: 'Test User',
          password: 'aValidPassw0rd',
          role: 'MAINTENANCE_TECHNICIAN',
          maintenanceCompanyId: 'dead-company-id',
        })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_NOT_FOUND',
      });
      const created = await userRepository.findByEmail(
        'shape3-create@example.com',
      );
      expect(created).toBeNull();
    });

    it('PATCH changing role to a maintenance role without maintenanceCompanyId is rejected with code MAINTENANCE_COMPANY_REQUIRED, no field changed (spec: Missing company when changing role to a maintenance role rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const before = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      const response = await agent
        .patch('/users/00000000-0000-7000-8000-000000000021')
        .send({ role: 'MAINTENANCE_COMPANY_MANAGER' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_REQUIRED',
      });
      const after = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      expect(after).toEqual(before);
    });

    it('PATCH with role present (non-maintenance) and maintenanceCompanyId present in the same body is rejected with code MAINTENANCE_COMPANY_NOT_ALLOWED, no field changed (spec: Company id rejected when changing role to a non-maintenance role)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const before = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      const response = await agent
        .patch('/users/00000000-0000-7000-8000-000000000021')
        .send({ role: 'MANAGER', maintenanceCompanyId: LIVE_COMPANY })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      });
      const after = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      expect(after).toEqual(before);
    });

    it('PATCH supplying only a maintenanceCompanyId for an existing non-maintenance user is rejected with code MAINTENANCE_COMPANY_NOT_ALLOWED, no field changed (spec: Update User conditional requirement)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const before = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      const response = await agent
        .patch('/users/00000000-0000-7000-8000-000000000021')
        .send({ maintenanceCompanyId: LIVE_COMPANY })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      });
      const after = await userRepository.findById(
        '00000000-0000-7000-8000-000000000021',
      );
      expect(after).toEqual(before);
    });

    it('PATCH supplying an unknown/soft-deleted maintenanceCompanyId for an existing maintenance-role user is rejected with code MAINTENANCE_COMPANY_NOT_FOUND, no field changed (spec: shape 3 via update)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const before = await userRepository.findById(
        '00000000-0000-7000-8000-000000000010',
      );
      const response = await agent
        .patch('/users/00000000-0000-7000-8000-000000000010')
        .send({ maintenanceCompanyId: 'dead-company-id-2' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_NOT_FOUND',
      });
      const after = await userRepository.findById(
        '00000000-0000-7000-8000-000000000010',
      );
      expect(after).toEqual(before);
    });
  });

  // maintenance-company design.md Decision 5 / Decision 7, spec.md "Update
  // User" — tasks.md 13.2: reassignment reflects immediately via GET;
  // demotion away from a maintenance role leaves maintenanceCompanyId
  // untouched (regression locking in the "no auto-clear, no rejection"
  // rule — the deliberately accepted anomaly this is NOT closing, design.md
  // Decision 6).
  describe('Reassignment and demotion (design.md Decision 5, spec.md Update User) — tasks.md 13.2', () => {
    it('PATCH reassigning a maintenance-role user to a different live company reflects immediately on GET', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000022',
        email: 'reassign-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000004',
        email: 'reassign-technician@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: 'reassign-company-a',
      });
      const { app } = await buildApp(
        [admin, technician],
        ['reassign-company-a', 'reassign-company-b'],
      );

      try {
        const agent = await loginAgent(app, 'reassign-admin@example.com');

        const patchResponse = await agent
          .patch(`/users/${technician.id}`)
          .send({ maintenanceCompanyId: 'reassign-company-b' })
          .expect(200);
        expect(patchResponse.body).toMatchObject({
          id: technician.id,
          maintenanceCompanyId: 'reassign-company-b',
        });

        const list = await agent.get('/users').expect(200);
        const found = (
          list.body as Array<{ id: string; maintenanceCompanyId: string }>
        ).find((user) => user.id === technician.id);
        expect(found?.maintenanceCompanyId).toBe('reassign-company-b');
      } finally {
        await app.close();
      }
    });

    it('PATCH demoting a maintenance-role user away from a maintenance role leaves maintenanceCompanyId untouched (spec: Role change away from a maintenance role leaves maintenanceCompanyId untouched)', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000027',
        email: 'demote-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000011',
        email: 'demote-technician@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: 'demote-company-a',
      });
      const { app } = await buildApp([admin, technician], ['demote-company-a']);

      try {
        const agent = await loginAgent(app, 'demote-admin@example.com');

        const patchResponse = await agent
          .patch(`/users/${technician.id}`)
          .send({ role: 'MANAGER' })
          .expect(200);
        expect(patchResponse.body).toMatchObject({
          id: technician.id,
          role: 'MANAGER',
          maintenanceCompanyId: 'demote-company-a',
        });

        const list = await agent.get('/users').expect(200);
        const found = (
          list.body as Array<{
            id: string;
            role: string;
            maintenanceCompanyId: string;
          }>
        ).find((user) => user.id === technician.id);
        expect(found?.role).toBe('MANAGER');
        expect(found?.maintenanceCompanyId).toBe('demote-company-a');
      } finally {
        await app.close();
      }
    });
  });

  // review-history-manager-capability/design.md Decision 5/6, spec.md
  // "Update User" managerCapabilities scenarios — tasks.md 3.18.
  describe('Manager capability grant/revoke (design.md Decision 5/6) — tasks.md 3.18', () => {
    it('grants VIEW_ALL_REVIEWS to a MANAGER and revokes it via an explicit empty array, both reflected immediately on GET', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000034',
        email: 'cap-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000030',
        email: 'cap-manager@example.com',
        role: 'MANAGER',
      });
      const { app } = await buildApp([admin, manager]);

      try {
        const agent = await loginAgent(app, 'cap-admin@example.com');

        const grantResponse = await agent
          .patch(`/users/${manager.id}`)
          .send({ managerCapabilities: ['VIEW_ALL_REVIEWS'] })
          .expect(200);
        expect(grantResponse.body).toMatchObject({
          id: manager.id,
          managerCapabilities: ['VIEW_ALL_REVIEWS'],
        });

        const listAfterGrant = await agent.get('/users').expect(200);
        const foundAfterGrant = (
          listAfterGrant.body as Array<{
            id: string;
            managerCapabilities: string[];
          }>
        ).find((user) => user.id === manager.id);
        expect(foundAfterGrant?.managerCapabilities).toEqual([
          'VIEW_ALL_REVIEWS',
        ]);

        const revokeResponse = await agent
          .patch(`/users/${manager.id}`)
          .send({ managerCapabilities: [] })
          .expect(200);
        expect(revokeResponse.body).toMatchObject({
          id: manager.id,
          managerCapabilities: [],
        });

        const listAfterRevoke = await agent.get('/users').expect(200);
        const foundAfterRevoke = (
          listAfterRevoke.body as Array<{
            id: string;
            managerCapabilities: string[];
          }>
        ).find((user) => user.id === manager.id);
        expect(foundAfterRevoke?.managerCapabilities).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it('leaves the capability unchanged when a PATCH omits the field entirely', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000023',
        email: 'cap-noop-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000016',
        email: 'cap-noop-manager@example.com',
        role: 'MANAGER',
        managerCapabilities: ['VIEW_ALL_REVIEWS'],
      });
      const { app } = await buildApp([admin, manager]);

      try {
        const agent = await loginAgent(app, 'cap-noop-admin@example.com');

        const patchResponse = await agent
          .patch(`/users/${manager.id}`)
          .send({ email: 'cap-noop-manager-renamed@example.com' })
          .expect(200);

        expect(patchResponse.body).toMatchObject({
          id: manager.id,
          managerCapabilities: ['VIEW_ALL_REVIEWS'],
        });
      } finally {
        await app.close();
      }
    });

    it('clears the capability server-side on a bare role change away from MANAGER, with no field in the payload', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000020',
        email: 'cap-clear-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000012',
        email: 'cap-clear-manager@example.com',
        role: 'MANAGER',
        managerCapabilities: ['VIEW_ALL_REVIEWS'],
      });
      const { app } = await buildApp([admin, manager]);

      try {
        const agent = await loginAgent(app, 'cap-clear-admin@example.com');

        const patchResponse = await agent
          .patch(`/users/${manager.id}`)
          .send({ role: 'SYSTEM_ADMIN' })
          .expect(200);

        expect(patchResponse.body).toMatchObject({
          id: manager.id,
          role: 'SYSTEM_ADMIN',
          managerCapabilities: [],
        });

        const list = await agent.get('/users').expect(200);
        const found = (
          list.body as Array<{ id: string; managerCapabilities: string[] }>
        ).find((user) => user.id === manager.id);
        expect(found?.managerCapabilities).toEqual([]);
      } finally {
        await app.close();
      }
    });

    it('rejects a managerCapabilities grant for a non-MANAGER resulting role with 400 MANAGER_CAPABILITIES_NOT_ALLOWED, leaving the user unchanged', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000017',
        email: 'cap-reject-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const otherAdmin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000002',
        email: 'cap-reject-other-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const { app } = await buildApp([admin, otherAdmin]);

      try {
        const agent = await loginAgent(app, 'cap-reject-admin@example.com');

        const response = await agent
          .patch(`/users/${otherAdmin.id}`)
          .send({ managerCapabilities: ['VIEW_ALL_REVIEWS'] })
          .expect(400);
        expect(response.body).toMatchObject({
          code: 'MANAGER_CAPABILITIES_NOT_ALLOWED',
        });

        const list = await agent.get('/users').expect(200);
        const found = (
          list.body as Array<{ id: string; managerCapabilities: string[] }>
        ).find((user) => user.id === otherAdmin.id);
        expect(found?.managerCapabilities).toEqual([]);
      } finally {
        await app.close();
      }
    });

    // design.md Decision 6's payload-decidable shape — the schema itself
    // rejects role+managerCapabilities in the SAME payload before the
    // request ever reaches UpdateUserUseCase.
    it('rejects a managerCapabilities grant on the SAME payload that changes role to a non-MANAGER role, with the schema-level 400', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000018',
        email: 'cap-schema-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000006',
        email: 'cap-schema-manager@example.com',
        role: 'MANAGER',
      });
      const { app } = await buildApp([admin, manager]);

      try {
        const agent = await loginAgent(app, 'cap-schema-admin@example.com');

        const response = await agent
          .patch(`/users/${manager.id}`)
          .send({
            role: 'SYSTEM_ADMIN',
            managerCapabilities: ['VIEW_ALL_REVIEWS'],
          })
          .expect(400);
        expect(response.body).toMatchObject({
          code: 'MANAGER_CAPABILITIES_NOT_ALLOWED',
        });
      } finally {
        await app.close();
      }
    });

    it('a newly created MANAGER holds an empty capability list, and POST /users rejects the field', async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000019',
        email: 'cap-create-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const { app } = await buildApp([admin]);

      try {
        const agent = await loginAgent(app, 'cap-create-admin@example.com');

        const createResponse = await agent
          .post('/users')
          .send({
            email: 'cap-created-manager@example.com',
            fullName: 'Test User',
            password: 'aValidPassw0rd',
            role: 'MANAGER',
            managerCapabilities: ['VIEW_ALL_REVIEWS'],
          })
          .expect(201);

        // createUserSchema has no managerCapabilities field at all — an
        // unknown key is silently stripped by Zod's default (non-strict)
        // object parsing, never persisted (proposal non-goal: "Granted on
        // edit only, never on creation").
        expect(createResponse.body).toMatchObject({
          role: 'MANAGER',
          managerCapabilities: [],
        });
      } finally {
        await app.close();
      }
    });
  });

  // maintenance-company spec.md "Grandfathered Maintenance-Role Users
  // Without a Company" (OQ2) — tasks.md 13.3. Seeded directly via
  // userRepository.seed() (bypassing the create-user pipe/use case
  // entirely), the same way a pre-existing DB row from before this
  // migration would look: a maintenance-role user with
  // maintenanceCompanyId: null. User's constructor performs no validation
  // (design.md Decision 5's explicit landmine callout), so this seed is a
  // faithful hermetic stand-in for that historical row.
  describe('Grandfathered companyless maintenance-role user (spec.md OQ2) — tasks.md 13.3', () => {
    let app: INestApplication<App>;
    const adminEmail = 'grandfathered-admin@example.com';
    const grandfatheredId = '00000000-0000-7000-8000-000000000001';
    const LIVE_COMPANY = 'grandfathered-live-company';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000005',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const grandfathered = await buildSeedUser({
        id: grandfatheredId,
        email: 'grandfathered@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: null,
      });
      ({ app } = await buildApp([admin, grandfathered], [LIVE_COMPANY]));
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /users/:id (via list) returns the grandfathered user unchanged, unrestricted (spec: Grandfathered user remains readable and listable indefinitely)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const list = await agent.get('/users').expect(200);
      const found = (
        list.body as Array<{
          id: string;
          role: string;
          maintenanceCompanyId: string | null;
        }>
      ).find((user) => user.id === grandfatheredId);

      expect(found).toMatchObject({
        id: grandfatheredId,
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: null,
      });
    });

    it('PATCH touching only an unrelated field is rejected with code MAINTENANCE_COMPANY_REQUIRED, user unchanged (spec: PATCH on a grandfathered user is rejected even for an unrelated field)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch(`/users/${grandfatheredId}`)
        .send({ email: 'grandfathered-renamed@example.com' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        code: 'MAINTENANCE_COMPANY_REQUIRED',
      });

      const list = await agent.get('/users').expect(200);
      const found = (list.body as Array<{ id: string; email: string }>).find(
        (user) => user.id === grandfatheredId,
      );
      expect(found?.email).toBe('grandfathered@example.com');
    });

    it('PATCH supplying a live maintenanceCompanyId resolves the invariant (spec: Supplying a company on that PATCH resolves the invariant)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch(`/users/${grandfatheredId}`)
        .send({ maintenanceCompanyId: LIVE_COMPANY })
        .expect(200);

      expect(response.body).toMatchObject({
        id: grandfatheredId,
        maintenanceCompanyId: LIVE_COMPANY,
      });

      const list = await agent.get('/users').expect(200);
      const found = (
        list.body as Array<{ id: string; maintenanceCompanyId: string }>
      ).find((user) => user.id === grandfatheredId);
      expect(found?.maintenanceCompanyId).toBe(LIVE_COMPANY);
    });
  });

  // authorization spec.md "The Company Association Itself Confers No
  // Permission" (renamed from "Maintenance-Role Permissions Stay Inert" by
  // review-history-company-scope) — tasks.md 13.4. Unit-level exhaustive
  // coverage of ROLE_PERMISSIONS (SYSTEM_ADMIN gets everything; MANAGER and
  // MAINTENANCE_TECHNICIAN stay []; MAINTENANCE_COMPANY_MANAGER holds only
  // reviewSession:read as of review-history-company-scope Phase 4) already
  // exists in role-permission.checker.spec.ts (tasks.md 4.2). The targeted
  // addition this suite is missing: confirming, at the HTTP/e2e level and
  // from the /users routes specifically, that a MAINTENANCE_TECHNICIAN or
  // MAINTENANCE_COMPANY_MANAGER caller — not just a generic non-admin
  // (MANAGER) as the existing "Anonymous and non-admin access control"
  // group already covers — gets 403 on every /users route, even though
  // their own maintenanceCompanyId is set (authorization spec: "The company
  // association itself confers no permission").
  describe('Maintenance-role holder gets 403 on /users (authorization spec) — tasks.md 13.4', () => {
    let app: INestApplication<App>;
    const technicianEmail = 'permissions-technician@example.com';
    let targetUserId: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000013',
        email: 'permissions-admin@example.com',
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000003',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
        maintenanceCompanyId: 'permissions-company',
      });
      const target = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000007',
        email: 'permissions-target@example.com',
        role: 'MANAGER',
      });
      targetUserId = target.id;
      ({ app } = await buildApp(
        [admin, technician, target],
        ['permissions-company'],
      ));
    });

    afterAll(async () => {
      await app.close();
    });

    it.each([
      ['POST', '/users'],
      ['GET', '/users'],
      ['PATCH', `/users/00000000-0000-7000-8000-000000000007`],
      ['DELETE', `/users/00000000-0000-7000-8000-000000000007`],
    ] as const)(
      'MAINTENANCE_TECHNICIAN caller (own maintenanceCompanyId set) -> 403 on %s %s',
      async (method, path) => {
        const agent = await loginAgent(app, technicianEmail);
        const req =
          method === 'POST'
            ? agent.post(path).send({
                email: 'blocked-by-technician@example.com',
                fullName: 'Test User',
                password: 'aValidPassw0rd',
                role: 'MANAGER',
              })
            : method === 'GET'
              ? agent.get(path)
              : method === 'PATCH'
                ? agent.patch(path).send({ email: 'blocked@example.com' })
                : agent.delete(path);

        const response = await req;
        expect(response.status).toBe(403);
      },
    );

    it('the targeted user is unaffected after every rejected attempt', async () => {
      const verifyAgent = await loginAgent(
        app,
        'permissions-admin@example.com',
      );
      const list = await verifyAgent.get('/users').expect(200);
      expect(
        (list.body as Array<{ id: string; role: string }>).find(
          (user) => user.id === targetUserId,
        )?.role,
      ).toBe('MANAGER');
    });
  });

  // auth-live-user-check: AuthenticatedGuard re-reads the user on every
  // request, so a real write through the API (not a repository poke) takes
  // effect on the target's still-valid session immediately.
  describe('Live user check on the target session (auth-live-user-check)', () => {
    const adminAEmail = 'live-admin-a@example.com';
    const adminBEmail = 'live-admin-b@example.com';
    const adminBId = '00000000-0000-7000-8000-000000000902';
    let app: INestApplication<App>;

    beforeEach(async () => {
      const adminA = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000901',
        email: adminAEmail,
        role: 'SYSTEM_ADMIN',
      });
      const adminB = await buildSeedUser({
        id: adminBId,
        email: adminBEmail,
        role: 'SYSTEM_ADMIN',
      });
      ({ app } = await buildApp([adminA, adminB]));
    });

    afterEach(async () => {
      await app.close();
    });

    it('a demoted admin is refused on GET /users with their still-valid session (403, not 200)', async () => {
      const agentA = await loginAgent(app, adminAEmail);
      const agentB = await loginAgent(app, adminBEmail);
      await agentB.get('/users').expect(200);

      await agentA
        .patch(`/users/${adminBId}`)
        .send({ role: 'MANAGER' })
        .expect(200);

      await agentB.get('/users').expect(403);
    });

    it('a soft-deleted admin is rejected with 401 on their still-valid session', async () => {
      const agentA = await loginAgent(app, adminAEmail);
      const agentB = await loginAgent(app, adminBEmail);
      await agentB.get('/auth/me').expect(200);

      await agentA.delete(`/users/${adminBId}`).expect(204);

      await agentB.get('/auth/me').expect(401);
    });
  });

  describe('Deactivated users and personal data erasure (TD-63)', () => {
    let app: INestApplication<App>;
    let eraser: FakeUserDataEraser;
    const adminEmail = 'erase-admin@example.com';
    const managerEmail = 'erase-manager@example.com';
    const activeId = '00000000-0000-7000-8000-000000000062';
    const deactivatedId = '00000000-0000-7000-8000-000000000063';
    const deactivatedAt = new Date('2026-01-01T00:00:00.000Z');

    beforeEach(async () => {
      ({ app, eraser } = await buildApp([
        await buildSeedUser({
          id: '00000000-0000-7000-8000-000000000061',
          email: adminEmail,
          role: 'SYSTEM_ADMIN',
        }),
        await buildSeedUser({
          id: activeId,
          email: managerEmail,
          role: 'MANAGER',
        }),
        await buildSeedUser({
          id: deactivatedId,
          email: 'gone@example.com',
          role: 'MAINTENANCE_TECHNICIAN',
          deletedAt: deactivatedAt,
        }),
      ]));
    });

    afterEach(async () => {
      await app.close();
    });

    it('lists only the deactivated users, with the date and nothing secret', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent.get('/users/deactivated').expect(200);

      expect(response.body).toEqual([
        {
          id: deactivatedId,
          email: 'gone@example.com',
          fullName: 'Test User',
          role: 'MAINTENANCE_TECHNICIAN',
          deactivatedAt: deactivatedAt.toISOString(),
        },
      ]);
    });

    it('erases a deactivated user once, then answers 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent.delete(`/users/${deactivatedId}/personal-data`).expect(204);
      expect(eraser.erasedIds).toEqual([deactivatedId]);

      await agent.delete(`/users/${deactivatedId}/personal-data`).expect(404);
    });

    it('answers 409 TRANSACTION_CONFLICT when the erasure collides with another change', async () => {
      const agent = await loginAgent(app, adminEmail);
      eraser.failNext = new TransactionConflictError();

      const response = await agent
        .delete(`/users/${deactivatedId}/personal-data`)
        .expect(409);

      expect(response.body).toMatchObject({ code: 'TRANSACTION_CONFLICT' });
    });

    it('answers 404 for an active or unknown user and 400 for a malformed id', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent.delete(`/users/${activeId}/personal-data`).expect(404);
      await agent
        .delete('/users/00000000-0000-7000-8000-000000000999/personal-data')
        .expect(404);
      const malformed = await agent
        .delete('/users/not-a-uuid/personal-data')
        .expect(400);

      expect(malformed.body).toMatchObject({ code: 'INVALID_USER_ID' });
      expect(eraser.erasedIds).toEqual([]);
    });

    it('refuses a non-admin (403) and an anonymous caller (401) on both endpoints', async () => {
      const manager = await loginAgent(app, managerEmail);
      const anonymous = request(app.getHttpServer());

      await manager.get('/users/deactivated').expect(403);
      await manager.delete(`/users/${deactivatedId}/personal-data`).expect(403);
      await anonymous.get('/users/deactivated').expect(401);
      await anonymous
        .delete(`/users/${deactivatedId}/personal-data`)
        .expect(401);

      expect(eraser.erasedIds).toEqual([]);
    });
  });

  describe('GET /auth/me returns role (tasks.md 8, design.md Testing Strategy)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'me-admin@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-000000000038',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      ({ app } = await buildApp([admin]));
    });

    afterAll(async () => {
      await app.close();
    });

    it('returns {id, email, role} for an authenticated SYSTEM_ADMIN', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent.get('/auth/me').expect(200);

      expect(response.body).toEqual({
        id: '00000000-0000-7000-8000-000000000038',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
    });
  });
});
