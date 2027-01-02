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
import { COMMUNITY_REPOSITORY } from '../src/modules/community/application/ports/community.repository.port';
import { InMemoryCommunityRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community.repository';
import {
  Community,
  type Locale,
} from '../src/modules/community/domain/community.entity';
import { INSPECTABLE_ELEMENT_REPOSITORY } from '../src/modules/inspectable-element/application/ports/inspectable-element.repository.port';
import { InMemoryInspectableElementRepository } from '../src/modules/inspectable-element/application/use-cases/testing/in-memory-inspectable-element.repository';
import { User } from '../src/modules/users/domain/user.entity';
import type { Role } from '../src/modules/users/domain/role';
// design.md Testing Strategy (E2E row) + tasks.md 10.x: reuse the SAME
// in-memory fakes the use-case unit specs already exercise (Phase 5), rather
// than hand-rolling new ones for this suite — mirrors
// test/community.e2e-spec.ts's and test/maintenance-company.e2e-spec.ts's
// reuse of their own in-memory repositories.
import { InMemoryUserRepository } from '../src/modules/users/application/use-cases/testing/in-memory-user.repository';
import { ELEMENT_TYPES } from '../src/modules/inspectable-element/domain/element-type';

// design.md Testing Strategy (E2E row): hermetic, no test DB — mirrors
// test/community.e2e-spec.ts / test/maintenance-company.e2e-spec.ts
// (USER_REPOSITORY, TOKEN_DENYLIST, COMMUNITY_REPOSITORY, and
// INSPECTABLE_ELEMENT_REPOSITORY overridden with in-memory doubles;
// PrismaService stubbed only so nothing tries to open a real DB connection
// via the @Global() PrismaModule).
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
  });
}

function buildCommunity(input: {
  id: string;
  name?: string;
  address?: string;
  locale?: Locale;
  deletedAt?: Date | null;
}): Community {
  return new Community({
    id: input.id,
    name: input.name ?? `Community ${input.id}`,
    address: input.address ?? '1 Example St',
    locale: input.locale ?? 'en',
    deletedAt: input.deletedAt ?? null,
  });
}

// Builds a fully isolated Nest app + in-memory repositories per test group,
// so mutation-heavy scenarios (cross-community isolation, guard rejections)
// never leak state into unrelated tests — mirrors
// test/community.e2e-spec.ts's buildApp isolation rationale.
async function buildApp(seed: {
  users?: User[];
  communities?: Community[];
}): Promise<{
  app: INestApplication<App>;
  userRepository: UserRepository;
  communityRepository: InMemoryCommunityRepository;
  elementRepository: InMemoryInspectableElementRepository;
}> {
  const userRepository = new InMemoryUserRepository();
  for (const user of seed.users ?? []) {
    userRepository.seed(user);
  }

  const communityRepository = new InMemoryCommunityRepository();
  for (const community of seed.communities ?? []) {
    communityRepository.seed(community);
  }

  const elementRepository = new InMemoryInspectableElementRepository();
  const tokenDenylist = new InMemoryTokenDenylist();

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(USER_REPOSITORY)
    .useValue(userRepository)
    .overrideProvider(TOKEN_DENYLIST)
    .useValue(tokenDenylist)
    .overrideProvider(REFRESH_TOKEN_STORE)
    .useFactory({ factory: () => new InMemoryRefreshTokenStore() })
    .overrideProvider(COMMUNITY_REPOSITORY)
    .useValue(communityRepository)
    .overrideProvider(INSPECTABLE_ELEMENT_REPOSITORY)
    .useValue(elementRepository)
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

  return { app, userRepository, communityRepository, elementRepository };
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

interface ElementResponseBody {
  id: string;
  communityId: string;
  elementType: string;
  name: string;
  description: string | null;
  location: string;
  serialNumber: string | null;
  installedAt: string;
  code: string;
  deactivatedAt: string | null;
  warning?: { code: string };
}

// label-printing/design.md Decision 2: 10 uppercase-alphanumeric chars,
// excluding 0/O/1/I/L.
const ELEMENT_CODE_PATTERN = /^[2-9A-HJKMNP-Z]{10}$/;

describe('Inspectable Elements (e2e)', () => {
  beforeAll(() => {
    // getAuthConfig() (auth.config.ts) runs at module-compile time once
    // AuthModule is part of the graph — must be set before the first
    // Test.createTestingModule(...).compile() call below.
    process.env.JWT_SECRET = 'e2e-test-jwt-secret-0123456789abcdef';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    process.env.JWT_EXPIRES_IN = '2h';
  });

  describe('CRUD full lifecycle + community-scoped isolation (tasks.md 10.1, inspectable-element-management spec)', () => {
    let app: INestApplication<App>;
    let elementRepository: InMemoryInspectableElementRepository;
    const adminEmail = 'ie-crud-admin@example.com';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — :communityId is validated as a UUID (INVALID_COMMUNITY_ID)
    // and these ids are used as real, successful path targets throughout this
    // block, not just "not found" placeholders.
    const communityAId = 'aaaaaaaa-0000-7000-8000-000000000001';
    const communityBId = 'bbbbbbbb-0000-7000-8000-000000000002';
    const softDeletedCommunityId = 'cccccccc-0000-7000-8000-000000000003';
    // Well-formed but never seeded — used where the test's point is "this
    // community does not exist", so it must survive :communityId UUID
    // validation and still reach the use case as a real 404 lookup.
    const nonExistentCommunityId = 'dddddddd-0000-7000-8000-000000000004';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'ie-crud-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const communityA = buildCommunity({ id: communityAId });
      const communityB = buildCommunity({ id: communityBId });
      const softDeletedCommunity = buildCommunity({
        id: softDeletedCommunityId,
        deletedAt: new Date(),
      });
      ({ app, elementRepository } = await buildApp({
        users: [admin],
        communities: [communityA, communityB, softDeletedCommunity],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('creates an element under an existing community (spec: Admin creates an element under an existing community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor pasillo',
          location: 'Planta baja',
          installedAt: '2026-03-15',
        })
        .expect(201);

      expect(response.body).toMatchObject({
        communityId: communityAId,
        elementType: 'EXTINGUISHER',
        name: 'Extintor pasillo',
        location: 'Planta baja',
        installedAt: '2026-03-15',
        description: null,
        serialNumber: null,
      });
      expect(response.body).toHaveProperty('id');
      expect((response.body as ElementResponseBody).code).toMatch(
        ELEMENT_CODE_PATTERN,
      );
    });

    // label-printing spec: two creates never collide on `code` (tasks.md
    // 3.8) — the real RandomElementCodeGenerator is wired via
    // InspectableElementModule (no fake here), so this exercises the
    // production adapter end to end.
    it('assigns distinct, well-formed codes across two creates (label-printing spec)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const first = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Code Extinguisher One',
          location: 'Hallway',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const second = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Code Extinguisher Two',
          location: 'Hallway',
          installedAt: '2026-03-15',
        })
        .expect(201);

      const firstCode = (first.body as ElementResponseBody).code;
      const secondCode = (second.body as ElementResponseBody).code;
      expect(firstCode).toMatch(ELEMENT_CODE_PATTERN);
      expect(secondCode).toMatch(ELEMENT_CODE_PATTERN);
      expect(firstCode).not.toBe(secondCode);
    });

    // label-printing/design.md Addendum Decision 10-12 + tasks.md 4.5: a
    // create body whose raw payload carries a `code` key is not rejected —
    // 2xx, the stored code is application-generated (never the submitted
    // value), and the response carries a warning.
    it('creates an element and warns when the request body carries a code key (spec: A supplied code is ignored and warned about)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Supplied Code Extinguisher',
          location: 'Hallway',
          installedAt: '2026-03-15',
          code: 'HACKEDCODE',
        })
        .expect(201);

      const body = response.body as ElementResponseBody;
      expect(body.code).not.toBe('HACKEDCODE');
      expect(body.code).toMatch(ELEMENT_CODE_PATTERN);
      expect(body.warning).toEqual({ code: 'SUPPLIED_CODE_IGNORED' });
    });

    // label-printing spec: "A supplied code is never a validation failure" +
    // "response MUST NOT include a warning field" on the clean path.
    it('creates an element with no warning field when the request body carries no code key (spec: Admin creates an element under an existing community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Clean Create Extinguisher',
          location: 'Hallway',
          installedAt: '2026-03-15',
        })
        .expect(201);

      expect(response.body).not.toHaveProperty('warning');
    });

    it.each(ELEMENT_TYPES)(
      'creates a %s element (spec: Every catalog type can be registered)',
      async (elementType) => {
        const agent = await loginAgent(app, adminEmail);

        const response = await agent
          .post(`/communities/${communityAId}/inspectable-elements`)
          .send({
            elementType,
            name: `New ${elementType}`,
            location: 'Ground floor',
            installedAt: '2026-01-15',
          })
          .expect(201);

        expect((response.body as ElementResponseBody).elementType).toBe(
          elementType,
        );
      },
    );

    it('rejects a type outside the catalog (spec: A type outside the catalog is rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'FIRE_DOOR',
          name: 'Rejected fire door',
          location: 'Ground floor',
          installedAt: '2026-01-15',
        })
        .expect(400);

      const list = await agent
        .get(`/communities/${communityAId}/inspectable-elements`)
        .expect(200);
      expect(
        (list.body as ElementResponseBody[]).map((element) => element.name),
      ).not.toContain('Rejected fire door');
    });

    it('rejects a request missing a required field (spec: Missing required field rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          name: 'No Type Extinguisher',
          location: 'Planta baja',
          installedAt: '2026-03-15',
        })
        .expect(400);
    });

    it('rejects create under a non-existent community, no element row created (spec: Non-existent community rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);
      const createSpy = jest.spyOn(elementRepository, 'create');

      const response = await agent
        .post(`/communities/${nonExistentCommunityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Ghost Extinguisher',
          location: 'Nowhere',
          installedAt: '2026-03-15',
        })
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'COMMUNITY_NOT_FOUND',
      });
      expect(createSpy).not.toHaveBeenCalled();
      createSpy.mockRestore();
    });

    it('rejects create under a soft-deleted community, no element row created (spec: Soft-deleted community rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);
      const createSpy = jest.spyOn(elementRepository, 'create');

      const response = await agent
        .post(`/communities/${softDeletedCommunityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Ghost Extinguisher',
          location: 'Nowhere',
          installedAt: '2026-03-15',
        })
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'COMMUNITY_NOT_FOUND',
      });
      expect(createSpy).not.toHaveBeenCalled();
      createSpy.mockRestore();
    });

    it('lists a community’s active elements, scoped strictly per community (spec: Admin lists elements for an existing community, Elements are scoped strictly per community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Scoped Extinguisher',
          location: 'Roof',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      const listA = await agent
        .get(`/communities/${communityAId}/inspectable-elements`)
        .expect(200);
      expect(Array.isArray(listA.body)).toBe(true);
      expect(
        (listA.body as ElementResponseBody[]).some(
          (element) => element.id === elementId,
        ),
      ).toBe(true);

      const listB = await agent
        .get(`/communities/${communityBId}/inspectable-elements`)
        .expect(200);
      expect(
        (listB.body as ElementResponseBody[]).some(
          (element) => element.id === elementId,
        ),
      ).toBe(false);

      const listedElement = (listA.body as ElementResponseBody[]).find(
        (element) => element.id === elementId,
      );
      expect(listedElement?.code).toMatch(ELEMENT_CODE_PATTERN);
      expect(listedElement?.code).toBe(
        (created.body as ElementResponseBody).code,
      );
    });

    it('rejects listing for a non-existent or soft-deleted community (spec: Non-existent or soft-deleted community rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const unknownResponse = await agent
        .get(`/communities/${nonExistentCommunityId}/inspectable-elements`)
        .expect(404);
      expect(unknownResponse.body).toMatchObject({
        statusCode: 404,
        code: 'COMMUNITY_NOT_FOUND',
      });

      const softDeletedResponse = await agent
        .get(`/communities/${softDeletedCommunityId}/inspectable-elements`)
        .expect(404);
      expect(softDeletedResponse.body).toMatchObject({
        statusCode: 404,
        code: 'COMMUNITY_NOT_FOUND',
      });
    });

    it("updates an element's fields (spec: Admin updates an element's fields)", async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'To Rename Extinguisher',
          location: 'Old Location',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;
      const originalCode = (created.body as ElementResponseBody).code;

      const response = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({
          name: 'Renamed Extinguisher',
          location: 'New Location',
          description: 'Recently serviced',
          serialNumber: 'SN-UPDATED',
          installedAt: '2026-04-01',
        })
        .expect(200);

      expect(response.body).toMatchObject({
        id: elementId,
        communityId: communityAId,
        name: 'Renamed Extinguisher',
        location: 'New Location',
        description: 'Recently serviced',
        serialNumber: 'SN-UPDATED',
        installedAt: '2026-04-01',
      });
      // label-printing/design.md Decision 8: code is immutable.
      expect((response.body as ElementResponseBody).code).toBe(originalCode);
    });

    // label-printing spec: PATCH carrying a `code` key is silently discarded
    // by the write contract (design.md Decision 8) — never a declared
    // create/update input, so the stored value never changes.
    it('leaves the stored code untouched when a PATCH body carries a code key (label-printing spec)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Code Immutability Extinguisher',
          location: 'Storage',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;
      const originalCode = (created.body as ElementResponseBody).code;

      const response = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({ name: 'Attempted Rename', code: 'HACKEDCODE' })
        .expect(200);

      expect((response.body as ElementResponseBody).code).toBe(originalCode);
      expect((response.body as ElementResponseBody).code).not.toBe(
        'HACKEDCODE',
      );
    });

    it('returns 404 INSPECTABLE_ELEMENT_NOT_FOUND updating a non-existent element id (spec: Update targets a non-existent element id)', async () => {
      const agent = await loginAgent(app, adminEmail);

      // uuid-path-validation branch: well-formed but nonexistent — a
      // non-UUID placeholder would now be rejected by the :elementId pipe
      // before reaching the use case (see the malformed-id case below).
      const response = await agent
        .patch(
          `/communities/${communityAId}/inspectable-elements/00000000-0000-7000-8000-000000000000`,
        )
        .send({ name: 'Ghost' })
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });
    });

    it('rejects a malformed elementId on PATCH .../inspectable-elements/:elementId with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/not-a-uuid`)
        .send({ name: 'Ghost' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_ELEMENT_ID',
      });
    });

    it('returns 404 INSPECTABLE_ELEMENT_NOT_FOUND updating a soft-deleted element (spec: Update targets a soft-deleted element)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Soon Deleted Extinguisher',
          location: 'Basement',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/${elementId}`,
        )
        .expect(204);

      const response = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({ name: 'Should Not Apply' })
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });
    });

    it('returns 404 INSPECTABLE_ELEMENT_NOT_FOUND on PATCH/DELETE against a different community than the element’s own (spec: Update targets an element belonging to a different community, Delete targets an element in a different community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Cross Community Extinguisher',
          location: 'Lobby',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      const patchResponse = await agent
        .patch(`/communities/${communityBId}/inspectable-elements/${elementId}`)
        .send({ name: 'Should Not Apply' })
        .expect(404);
      expect(patchResponse.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });

      const deleteResponse = await agent
        .delete(
          `/communities/${communityBId}/inspectable-elements/${elementId}`,
        )
        .expect(404);
      expect(deleteResponse.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });

      // The element must still be listed, untouched, under its real
      // community (A) — the cross-community attempts must not have applied.
      const listA = await agent
        .get(`/communities/${communityAId}/inspectable-elements`)
        .expect(200);
      const stillThere = (listA.body as ElementResponseBody[]).find(
        (element) => element.id === elementId,
      );
      expect(stillThere).toMatchObject({
        id: elementId,
        name: 'Cross Community Extinguisher',
      });
    });

    it('soft-deletes an element, excluded from the list afterwards (spec: Admin soft-deletes an element, Soft-deleted elements excluded from the list)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'To Delete Extinguisher',
          location: 'Garage',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/${elementId}`,
        )
        .expect(204);

      const list = await agent
        .get(`/communities/${communityAId}/inspectable-elements`)
        .expect(200);
      expect(
        (list.body as ElementResponseBody[]).some(
          (element) => element.id === elementId,
        ),
      ).toBe(false);
    });

    it('returns 404 INSPECTABLE_ELEMENT_NOT_FOUND deleting a missing or already soft-deleted element (spec: Delete targets an element that is missing, soft-deleted, or in a different community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      // uuid-path-validation branch: well-formed but nonexistent, same
      // rationale as the PATCH case above.
      const missingResponse = await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/00000000-0000-7000-8000-000000000000`,
        )
        .expect(404);
      expect(missingResponse.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Already Deleted Extinguisher',
          location: 'Attic',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;
      await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/${elementId}`,
        )
        .expect(204);

      const repeatResponse = await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/${elementId}`,
        )
        .expect(404);
      expect(repeatResponse.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });
    });

    // uuid-path-validation branch: same gap as PATCH above, on DELETE.
    // Guard-before-pipe ordering is already pinned by the anonymous-401
    // check on this controller (a fixed non-UUID `elementId` on PATCH/
    // DELETE already asserts 401, not 400).
    it('rejects a malformed elementId on DELETE .../inspectable-elements/:elementId with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .delete(`/communities/${communityAId}/inspectable-elements/not-a-uuid`)
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_ELEMENT_ID',
      });
    });

    // uuid-path-validation branch: :communityId is now validated the same
    // way as :elementId, on every route that takes it.
    it('rejects a malformed communityId on POST .../inspectable-elements with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/communities/not-a-uuid/inspectable-elements')
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Ghost Extinguisher',
          location: 'Nowhere',
          installedAt: '2026-03-15',
        })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_COMMUNITY_ID',
      });
    });

    it('rejects a malformed communityId on GET .../inspectable-elements with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .get('/communities/not-a-uuid/inspectable-elements')
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_COMMUNITY_ID',
      });
    });

    it('rejects a malformed communityId on PATCH .../inspectable-elements/:elementId with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Malformed Community Patch Extinguisher',
          location: 'Roof',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      const response = await agent
        .patch(`/communities/not-a-uuid/inspectable-elements/${elementId}`)
        .send({ name: 'Ghost' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_COMMUNITY_ID',
      });
    });

    it('rejects a malformed communityId on DELETE .../inspectable-elements/:elementId with 400, not a 404', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Malformed Community Delete Extinguisher',
          location: 'Roof',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      const response = await agent
        .delete(`/communities/not-a-uuid/inspectable-elements/${elementId}`)
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_COMMUNITY_ID',
      });
    });

    // review-session/design.md Decision 3 + inspectable-element-management
    // spec.md "Element Active State" / "Decommission and Reactivate an
    // Element": full round trip, reusing inspectableElement:update.
    it('decommissions and reactivates an element, and the list is unaffected by lifecycle filtering (spec: Admin decommissions and reactivates an element, Element Lifecycle Filtering Unchanged)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Decommission Round Trip Extinguisher',
          location: 'Roof',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;
      expect((created.body as ElementResponseBody).deactivatedAt).toBeNull();

      const decommissioned = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({ deactivated: true })
        .expect(200);
      expect(
        (decommissioned.body as ElementResponseBody).deactivatedAt,
      ).not.toBeNull();

      // Still listed (spec: "Element State Exposed on Element Responses" —
      // decommissioned elements stay in the list, only soft-deleted ones are
      // excluded).
      const listAfterDecommission = await agent
        .get(`/communities/${communityAId}/inspectable-elements`)
        .expect(200);
      const listedDecommissioned = (
        listAfterDecommission.body as ElementResponseBody[]
      ).find((element) => element.id === elementId);
      expect(listedDecommissioned).toBeDefined();
      expect(listedDecommissioned?.deactivatedAt).not.toBeNull();

      const reactivated = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({ deactivated: false })
        .expect(200);
      expect(
        (reactivated.body as ElementResponseBody).deactivatedAt,
      ).toBeNull();
    });

    // spec: "Decommission targets a missing, soft-deleted or wrong-community
    // element" — reactivating a soft-deleted element 404s via the existing
    // update path, exactly like any other field update.
    it('returns 404 INSPECTABLE_ELEMENT_NOT_FOUND decommissioning a soft-deleted element', async () => {
      const agent = await loginAgent(app, adminEmail);

      const created = await agent
        .post(`/communities/${communityAId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Soft Deleted Before Decommission',
          location: 'Basement',
          installedAt: '2026-03-15',
        })
        .expect(201);
      const elementId = (created.body as ElementResponseBody).id;

      await agent
        .delete(
          `/communities/${communityAId}/inspectable-elements/${elementId}`,
        )
        .expect(204);

      const response = await agent
        .patch(`/communities/${communityAId}/inspectable-elements/${elementId}`)
        .send({ deactivated: true })
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        code: 'INSPECTABLE_ELEMENT_NOT_FOUND',
      });
    });
  });

  describe('No uniqueness on name, location, or serialNumber (tasks.md 10.1, spec: No Uniqueness Constraints on Name, Location, or Serial Number)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'ie-unique-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — see the CRUD describe block above.
    const communityId = 'eeeeeeee-0000-7000-8000-000000000005';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'ie-unique-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const community = buildCommunity({ id: communityId });
      ({ app } = await buildApp({ users: [admin], communities: [community] }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('accepts two elements with identical name and location (spec: Two elements share the same name and location)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const first = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor pasillo',
          location: 'Planta baja',
          installedAt: '2026-03-15',
        })
        .expect(201);

      const second = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor pasillo',
          location: 'Planta baja',
          installedAt: '2026-03-16',
        })
        .expect(201);

      expect((first.body as ElementResponseBody).id).not.toBe(
        (second.body as ElementResponseBody).id,
      );

      const list = await agent
        .get(`/communities/${communityId}/inspectable-elements`)
        .expect(200);
      const ids = (list.body as ElementResponseBody[]).map(
        (element) => element.id,
      );
      expect(ids).toEqual(
        expect.arrayContaining([
          (first.body as ElementResponseBody).id,
          (second.body as ElementResponseBody).id,
        ]),
      );
    });

    it('accepts duplicated and absent serialNumber values (spec: serialNumber may be omitted or duplicated)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Serial Holder One',
          location: 'Zone A',
          installedAt: '2026-03-15',
          serialNumber: 'SN-001',
        })
        .expect(201);

      const duplicate = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Serial Holder Two',
          location: 'Zone B',
          installedAt: '2026-03-15',
          serialNumber: 'SN-001',
        })
        .expect(201);
      expect((duplicate.body as ElementResponseBody).serialNumber).toBe(
        'SN-001',
      );

      const noSerial = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Serial Holder Three',
          location: 'Zone C',
          installedAt: '2026-03-15',
        })
        .expect(201);
      expect((noSerial.body as ElementResponseBody).serialNumber).toBeNull();
    });
  });

  describe('Anonymous and non-admin access control on every inspectable-elements route (tasks.md 10.2, authorization spec)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'ie-guard-admin@example.com';
    const managerEmail = 'ie-guard-manager@example.com';
    const mcManagerEmail = 'ie-guard-mc-manager@example.com';
    const technicianEmail = 'ie-guard-technician@example.com';
    const representativeEmail = 'ie-guard-representative@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — see the CRUD describe block above.
    const communityId = 'ffffffff-0000-7000-8000-000000000006';
    const elementId = 'ie-guard-element-id';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'ie-guard-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const manager = await buildSeedUser({
        id: 'ie-guard-manager-id',
        email: managerEmail,
        role: 'MANAGER',
      });
      const mcManager = await buildSeedUser({
        id: 'ie-guard-mc-manager-id',
        email: mcManagerEmail,
        role: 'MAINTENANCE_COMPANY_MANAGER',
      });
      const technician = await buildSeedUser({
        id: 'ie-guard-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const representative = await buildSeedUser({
        id: 'ie-guard-representative-id',
        email: representativeEmail,
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const community = buildCommunity({ id: communityId });
      ({ app } = await buildApp({
        users: [admin, manager, mcManager, technician, representative],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    const routes = [
      ['POST', `/communities/${communityId}/inspectable-elements`],
      ['GET', `/communities/${communityId}/inspectable-elements`],
      [
        'PATCH',
        `/communities/${communityId}/inspectable-elements/${elementId}`,
      ],
      [
        'DELETE',
        `/communities/${communityId}/inspectable-elements/${elementId}`,
      ],
    ] as const;

    function sendRoute(
      agent: ReturnType<typeof request>,
      method: (typeof routes)[number][0],
      path: string,
    ) {
      switch (method) {
        case 'POST':
          return agent.post(path).send({
            elementType: 'EXTINGUISHER',
            name: 'x',
            location: 'x',
            installedAt: '2026-03-15',
          });
        case 'GET':
          return agent.get(path);
        case 'PATCH':
          return agent.patch(path).send({ name: 'x' });
        case 'DELETE':
          return agent.delete(path);
      }
    }

    // authorization spec: "Unauthenticated caller is rejected before role
    // check" — 401 on every inspectable-elements route, no session cookie.
    it.each(routes)('anonymous %s %s -> 401', async (method, path) => {
      const req = request(app.getHttpServer());
      const response = await sendRoute(req, method, path);
      expect(response.status).toBe(401);
    });

    // uuid-path-validation branch: guards run before param pipes, so an
    // unauthenticated request with a malformed :communityId still gets
    // 401, never the 400 that a would-be INVALID_COMMUNITY_ID pipe error
    // would produce for an authenticated caller.
    it('anonymous GET /communities/not-a-uuid/inspectable-elements -> 401, not 400', async () => {
      const req = request(app.getHttpServer());
      const response = await req.get(
        '/communities/not-a-uuid/inspectable-elements',
      );
      expect(response.status).toBe(401);
    });

    // authorization spec: "Non-admin role is rejected" — 403 for each of the
    // 4 named non-admin roles, proving the corresponding ROLE_PERMISSIONS
    // rows stay [] (spec: "Non-admin roles stay mapped to no permissions").
    const nonAdminEmails: Array<[Role, string]> = [
      ['MANAGER', managerEmail],
      ['MAINTENANCE_COMPANY_MANAGER', mcManagerEmail],
      ['MAINTENANCE_TECHNICIAN', technicianEmail],
      ['COMMUNITY_REPRESENTATIVE', representativeEmail],
    ];

    for (const [role, email] of nonAdminEmails) {
      it.each(routes)(`${role} %s %s -> 403`, async (method, path) => {
        const agent = await loginAgent(app, email);
        const response = await sendRoute(agent, method, path);
        expect(response.status).toBe(403);
      });
    }

    // review-session/design.md Decision 3: the decommission/reactivate
    // control reuses `inspectableElement:update` — no new permission — so
    // the same non-admin 403 matrix applies to the `{ deactivated: true }`
    // payload shape, not just the generic PATCH body exercised above.
    for (const [role, email] of nonAdminEmails) {
      it(`${role} PATCH /communities/:communityId/inspectable-elements/:id { deactivated: true } -> 403`, async () => {
        const agent = await loginAgent(app, email);
        const response = await agent
          .patch(
            `/communities/${communityId}/inspectable-elements/${elementId}`,
          )
          .send({ deactivated: true });
        expect(response.status).toBe(403);
      });
    }

    it('SYSTEM_ADMIN is permitted through the guard (authorization spec: SYSTEM_ADMIN is permitted)', async () => {
      const agent = await loginAgent(app, adminEmail);
      await agent
        .get(`/communities/${communityId}/inspectable-elements`)
        .expect(200);
    });
  });
});
