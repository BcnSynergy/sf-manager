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
import { COMMUNITY_REPRESENTATIVE_REPOSITORY } from '../src/modules/community/application/ports/community-representative.repository.port';
import { COMMUNITY_TECHNICIAN_REPOSITORY } from '../src/modules/community/application/ports/community-technician.repository.port';
import {
  INSPECTABLE_ELEMENT_COUNTER,
  type InspectableElementCounter,
} from '../src/modules/community/application/ports/inspectable-element-counter.port';
import { InMemoryCommunityRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community.repository';
import { INSPECTABLE_ELEMENT_REPOSITORY } from '../src/modules/inspectable-element/application/ports/inspectable-element.repository.port';
import { InMemoryInspectableElementRepository } from '../src/modules/inspectable-element/application/use-cases/testing/in-memory-inspectable-element.repository';
import { InMemoryCommunityRepresentativeRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community-representative.repository';
import { InMemoryCommunityTechnicianRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community-technician.repository';
import {
  Community,
  type Locale,
} from '../src/modules/community/domain/community.entity';
import { CommunityRepresentative } from '../src/modules/community/domain/community-representative.entity';
import { CommunityTechnician } from '../src/modules/community/domain/community-technician.entity';
import { User } from '../src/modules/users/domain/user.entity';
import type { Role } from '../src/modules/users/domain/role';
// design.md Testing Strategy (E2E row) + tasks.md 11.x: reuse the SAME
// in-memory fakes the use-case unit specs already exercise (Phases 4/6/9),
// rather than hand-rolling new ones for this suite — mirrors
// test/users.e2e-spec.ts's reuse of InMemoryUserRepository.
import { InMemoryUserRepository } from '../src/modules/users/application/use-cases/testing/in-memory-user.repository';

// design.md Testing Strategy (E2E row): hermetic, no test DB — mirrors
// test/users.e2e-spec.ts / test/auth.e2e-spec.ts (USER_REPOSITORY,
// TOKEN_DENYLIST, and the three community repository ports overridden with
// in-memory doubles; PrismaService stubbed only so nothing tries to open a
// real DB connection via the @Global() PrismaModule).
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

// inspectable-elements/design.md Decision 4 + tasks.md 10.3: reads from the
// SAME in-memory element repository the delete-guard tests create elements
// through (via the real POST /communities/:communityId/inspectable-elements
// route), so DELETE /communities/:id exercises the real
// SoftDeleteCommunityUseCase -> InspectableElementCounter -> policy chain
// end to end. Without this override, INSPECTABLE_ELEMENT_COUNTER resolves to
// the default PrismaInspectableElementCounter, which crashes against the
// PrismaService stub below (no real DB in this hermetic suite) — this was a
// latent gap in buildApp: EVERY existing DELETE /communities/:id e2e call
// broke this way as soon as SoftDeleteCommunityUseCase started depending on
// INSPECTABLE_ELEMENT_COUNTER (Phase 3 / PR #59), silently failing the
// "Soft-delete cascade to representative" tests below with a 500 instead of
// 204. Confirmed via `npx jest community.e2e-spec.ts` on main before this
// fix; the fix is test-infrastructure only, no apps/api/src change.
class InMemoryInspectableElementCounter implements InspectableElementCounter {
  constructor(
    private readonly elementRepository: InMemoryInspectableElementRepository,
  ) {}

  async countActiveByCommunity(communityId: string): Promise<number> {
    const elements =
      await this.elementRepository.findAllByCommunity(communityId);
    return elements.length;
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

function buildRepresentative(input: {
  id: string;
  communityId: string;
  userId: string;
  deactivatedAt?: Date | null;
}): CommunityRepresentative {
  return new CommunityRepresentative({
    id: input.id,
    communityId: input.communityId,
    userId: input.userId,
    deactivatedAt: input.deactivatedAt ?? null,
  });
}

function buildTechnician(input: {
  id: string;
  communityId: string;
  userId: string;
  deactivatedAt?: Date | null;
}): CommunityTechnician {
  return new CommunityTechnician({
    id: input.id,
    communityId: input.communityId,
    userId: input.userId,
    deactivatedAt: input.deactivatedAt ?? null,
  });
}

// Builds a fully isolated Nest app + in-memory repositories per test group,
// so mutation-heavy scenarios (exclusivity swap, soft-delete cascade) never
// leak state into unrelated tests — mirrors test/users.e2e-spec.ts's
// buildApp isolation rationale (design.md Decision 2's countActiveByUser is
// a GLOBAL count, same isolation hazard as countActiveByRole there).
async function buildApp(seed: {
  users?: User[];
  communities?: Community[];
  representatives?: CommunityRepresentative[];
  technicians?: CommunityTechnician[];
}): Promise<{
  app: INestApplication<App>;
  userRepository: UserRepository;
  communityRepository: InMemoryCommunityRepository;
  representativeRepository: InMemoryCommunityRepresentativeRepository;
  technicianRepository: InMemoryCommunityTechnicianRepository;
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

  const representativeRepository =
    new InMemoryCommunityRepresentativeRepository();
  for (const representative of seed.representatives ?? []) {
    representativeRepository.seed(representative);
  }

  const technicianRepository = new InMemoryCommunityTechnicianRepository();
  for (const technician of seed.technicians ?? []) {
    technicianRepository.seed(technician);
  }

  const elementRepository = new InMemoryInspectableElementRepository();
  const elementCounter = new InMemoryInspectableElementCounter(
    elementRepository,
  );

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
    .overrideProvider(COMMUNITY_REPRESENTATIVE_REPOSITORY)
    .useValue(representativeRepository)
    .overrideProvider(COMMUNITY_TECHNICIAN_REPOSITORY)
    .useValue(technicianRepository)
    .overrideProvider(INSPECTABLE_ELEMENT_REPOSITORY)
    .useValue(elementRepository)
    .overrideProvider(INSPECTABLE_ELEMENT_COUNTER)
    .useValue(elementCounter)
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

  return {
    app,
    userRepository,
    communityRepository,
    representativeRepository,
    technicianRepository,
    elementRepository,
  };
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

describe('Communities (e2e)', () => {
  beforeAll(() => {
    // getAuthConfig() (auth.config.ts) runs at module-compile time once
    // AuthModule is part of the graph — must be set before the first
    // Test.createTestingModule(...).compile() call below.
    process.env.JWT_SECRET = 'e2e-test-jwt-secret-0123456789abcdef';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    process.env.JWT_EXPIRES_IN = '2h';
  });

  describe('Community CRUD happy paths (tasks.md 11.1)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'crud-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // this id is used as a real, successful path target below.
    const EXISTING_COMMUNITY_ID = '00000000-0000-7000-8000-000000000047';
    // Well-formed but never seeded — used where the test's point is "this
    // community does not exist", so it must survive :id UUID validation
    // and still reach the use case as a real 404 lookup.
    const NONEXISTENT_COMMUNITY_ID = '00000000-0000-7000-8000-000000000048';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'crud-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const existing = buildCommunity({ id: EXISTING_COMMUNITY_ID });
      ({ app } = await buildApp({ users: [admin], communities: [existing] }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('creates a community (spec: Admin creates a community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post('/communities')
        .send({ name: 'Sunset Towers', address: '10 Main St', locale: 'en' })
        .expect(201);

      expect(response.body).toMatchObject({
        name: 'Sunset Towers',
        address: '10 Main St',
        locale: 'en',
      });
      expect(response.body).toHaveProperty('id');
    });

    it('rejects a request missing required fields (spec: Missing required field rejected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post('/communities')
        .send({ name: 'Incomplete Community' })
        .expect(400);
    });

    it('lists communities (spec: Admin lists communities)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent.get('/communities').expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(
        (response.body as Array<{ id: string }>).some(
          (community) => community.id === EXISTING_COMMUNITY_ID,
        ),
      ).toBe(true);
    });

    it("updates a community's fields (spec: Admin updates a community)", async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .patch(`/communities/${EXISTING_COMMUNITY_ID}`)
        .send({ name: 'Renamed Community', locale: 'es' })
        .expect(200);

      expect(response.body).toMatchObject({
        id: EXISTING_COMMUNITY_ID,
        name: 'Renamed Community',
        locale: 'es',
      });
    });

    it('returns 404 when updating a non-existent community (spec: Update targets a non-existent community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .patch(`/communities/${NONEXISTENT_COMMUNITY_ID}`)
        .send({ name: 'Ghost' })
        .expect(404);
    });

    it('soft-deletes a community (spec: Admin soft-deletes a community)', async () => {
      const agent = await loginAgent(app, adminEmail);
      const created = await agent
        .post('/communities')
        .send({ name: 'To Delete', address: '1 Gone Ave', locale: 'en' })
        .expect(201);

      await agent
        .delete(`/communities/${(created.body as { id: string }).id}`)
        .expect(204);

      const list = await agent.get('/communities').expect(200);
      expect(
        (list.body as Array<{ id: string }>).some(
          (community) => community.id === (created.body as { id: string }).id,
        ),
      ).toBe(false);
    });
  });

  describe('Soft-delete cascade to representative (tasks.md 11.2, community-management + community-assignments specs)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'cascade-admin@example.com';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // these ids are used as real path targets below (DELETE/GET
    // /communities/:id...). The rep user ids below never reach :userId in
    // this block (no representative-assignment DELETE/reactivate call), so
    // they stay plain placeholders.
    const CASCADE_COMMUNITY_SOLE_ID = '00000000-0000-7000-8000-000000000049';
    const CASCADE_COMMUNITY_MULTI_C1_ID =
      '00000000-0000-7000-8000-000000000050';
    const CASCADE_COMMUNITY_MULTI_C2_ID =
      '00000000-0000-7000-8000-000000000051';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'cascade-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const repA = await buildSeedUser({
        id: 'cascade-rep-sole-id',
        email: 'cascade-rep-sole@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const repB = await buildSeedUser({
        id: 'cascade-rep-multi-id',
        email: 'cascade-rep-multi@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });

      const communitySole = buildCommunity({ id: CASCADE_COMMUNITY_SOLE_ID });
      const communityMultiC1 = buildCommunity({
        id: CASCADE_COMMUNITY_MULTI_C1_ID,
      });
      const communityMultiC2 = buildCommunity({
        id: CASCADE_COMMUNITY_MULTI_C2_ID,
      });

      const soleAssignment = buildRepresentative({
        id: 'cascade-assignment-sole',
        communityId: communitySole.id,
        userId: repA.id,
      });
      const multiAssignmentC1 = buildRepresentative({
        id: 'cascade-assignment-multi-c1',
        communityId: communityMultiC1.id,
        userId: repB.id,
      });
      const multiAssignmentC2 = buildRepresentative({
        id: 'cascade-assignment-multi-c2',
        communityId: communityMultiC2.id,
        userId: repB.id,
      });

      ({ app } = await buildApp({
        users: [admin, repA, repB],
        communities: [communitySole, communityMultiC1, communityMultiC2],
        representatives: [soleAssignment, multiAssignmentC1, multiAssignmentC2],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('deactivates the sole-community active representative on community soft-delete', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .delete(`/communities/${CASCADE_COMMUNITY_SOLE_ID}`)
        .expect(204);

      const representatives = await agent
        .get(`/communities/${CASCADE_COMMUNITY_SOLE_ID}/representatives`)
        .expect(200);

      const record = (
        representatives.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === 'cascade-rep-sole-id');
      expect(record?.deactivatedAt).not.toBeNull();
    });

    it('leaves an active-elsewhere representative unchanged on community soft-delete', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .delete(`/communities/${CASCADE_COMMUNITY_MULTI_C1_ID}`)
        .expect(204);

      const representativesC1 = await agent
        .get(`/communities/${CASCADE_COMMUNITY_MULTI_C1_ID}/representatives`)
        .expect(200);
      const recordC1 = (
        representativesC1.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === 'cascade-rep-multi-id');
      expect(recordC1?.deactivatedAt).toBeNull();

      const representativesC2 = await agent
        .get(`/communities/${CASCADE_COMMUNITY_MULTI_C2_ID}/representatives`)
        .expect(200);
      const recordC2 = (
        representativesC2.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === 'cascade-rep-multi-id');
      expect(recordC2?.deactivatedAt).toBeNull();
    });
  });

  describe('Eligibility rejection on add (tasks.md 11.3, community-assignments spec: Ineligible role rejected)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'eligibility-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // this id is used as a real path target below. The wrong-role user id
    // never reaches :userId in this block (body-only), so it stays a plain
    // placeholder.
    const ELIGIBILITY_COMMUNITY_ID = '00000000-0000-7000-8000-000000000052';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'eligibility-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const wrongRoleUser = await buildSeedUser({
        id: 'eligibility-wrong-role-id',
        email: 'eligibility-wrong-role@example.com',
        role: 'MANAGER',
      });
      const community = buildCommunity({ id: ELIGIBILITY_COMMUNITY_ID });
      ({ app } = await buildApp({
        users: [admin, wrongRoleUser],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects adding a wrong-role user as representative with 409 code INELIGIBLE_ROLE, no assignment created', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${ELIGIBILITY_COMMUNITY_ID}/representatives`)
        .send({ userId: 'eligibility-wrong-role-id' })
        .expect(409);

      // spec: "Ineligible-role 409 is distinguishable from the other two" —
      // code is additive, statusCode/error/message unchanged in shape.
      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'INELIGIBLE_ROLE',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );

      const representatives = await agent
        .get(`/communities/${ELIGIBILITY_COMMUNITY_ID}/representatives`)
        .expect(200);
      expect(
        (representatives.body as Array<{ userId: string }>).some(
          (entry) => entry.userId === 'eligibility-wrong-role-id',
        ),
      ).toBe(false);
    });

    it('rejects adding a wrong-role user as technician with 409 code INELIGIBLE_ROLE, no assignment created', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${ELIGIBILITY_COMMUNITY_ID}/technicians`)
        .send({ userId: 'eligibility-wrong-role-id' })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'INELIGIBLE_ROLE',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );

      const technicians = await agent
        .get(`/communities/${ELIGIBILITY_COMMUNITY_ID}/technicians`)
        .expect(200);
      expect(
        (technicians.body as Array<{ userId: string }>).some(
          (entry) => entry.userId === 'eligibility-wrong-role-id',
        ),
      ).toBe(false);
    });

    it('rejects adding a request missing userId with 400, carrying no code (spec: 404 and 400 responses on assignment routes are unaffected)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${ELIGIBILITY_COMMUNITY_ID}/representatives`)
        .send({})
        .expect(400);

      expect(response.body).not.toHaveProperty('code');
    });
  });

  describe('Already-assigned 409 on repeat assignment (tasks.md 1.4, spec: Already-assigned 409 is distinguishable from ineligible-role 409)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'already-assigned-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — see the CRUD describe block above. The rep/tech user
    // ids below never reach :userId in this block (body-only), so they
    // stay plain placeholders.
    const ALREADY_ASSIGNED_COMMUNITY_ID =
      '00000000-0000-7000-8000-000000000053';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'already-assigned-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const rep = await buildSeedUser({
        id: 'already-assigned-rep-id',
        email: 'already-assigned-rep@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const tech = await buildSeedUser({
        id: 'already-assigned-tech-id',
        email: 'already-assigned-tech@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community = buildCommunity({ id: ALREADY_ASSIGNED_COMMUNITY_ID });
      ({ app } = await buildApp({
        users: [admin, rep, tech],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects re-adding an active representative assignment with 409 code ASSIGNMENT_ALREADY_EXISTS', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${ALREADY_ASSIGNED_COMMUNITY_ID}/representatives`)
        .send({ userId: 'already-assigned-rep-id' })
        .expect(201);

      const response = await agent
        .post(`/communities/${ALREADY_ASSIGNED_COMMUNITY_ID}/representatives`)
        .send({ userId: 'already-assigned-rep-id' })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'ASSIGNMENT_ALREADY_EXISTS',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );
    });

    it('rejects re-adding an active technician assignment with 409 code ASSIGNMENT_ALREADY_EXISTS', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${ALREADY_ASSIGNED_COMMUNITY_ID}/technicians`)
        .send({ userId: 'already-assigned-tech-id' })
        .expect(201);

      const response = await agent
        .post(`/communities/${ALREADY_ASSIGNED_COMMUNITY_ID}/technicians`)
        .send({ userId: 'already-assigned-tech-id' })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'ASSIGNMENT_ALREADY_EXISTS',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );
    });
  });

  describe('Exclusivity swap, reactivation, and multi-community warning (tasks.md 11.4)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'exclusivity-admin@example.com';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — see the CRUD describe block above.
    const EXCLUSIVITY_COMMUNITY_1_ID = '00000000-0000-7000-8000-000000000054';
    const EXCLUSIVITY_COMMUNITY_2_ID = '00000000-0000-7000-8000-000000000055';
    // repA's id is a real :userId path target below (the reactivate
    // route), so it must also be a well-formed UUID; repB's id never
    // reaches :userId in this block (body-only), so it stays a plain
    // placeholder.
    const EXCLUSIVITY_REP_A_USER_ID = '00000000-0000-7000-8000-000000000056';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'exclusivity-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const repA = await buildSeedUser({
        id: EXCLUSIVITY_REP_A_USER_ID,
        email: 'exclusivity-rep-a@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const repB = await buildSeedUser({
        id: 'exclusivity-rep-b-id',
        email: 'exclusivity-rep-b@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const community1 = buildCommunity({ id: EXCLUSIVITY_COMMUNITY_1_ID });
      const community2 = buildCommunity({ id: EXCLUSIVITY_COMMUNITY_2_ID });
      ({ app } = await buildApp({
        users: [admin, repA, repB],
        communities: [community1, community2],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('first activation carries no warning (spec: First-time activation carries no warning)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives`)
        .send({ userId: EXCLUSIVITY_REP_A_USER_ID })
        .expect(201);

      expect(response.body).not.toHaveProperty('warning');
    });

    it('activating a new representative deactivates the previous one, exactly one active (spec: Activating a new representative deactivates the previous one)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives`)
        .send({ userId: 'exclusivity-rep-b-id' })
        .expect(201);
      expect(response.body).not.toHaveProperty('warning');

      const representatives = await agent
        .get(`/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives`)
        .expect(200);
      const records = representatives.body as Array<{
        userId: string;
        deactivatedAt: string | null;
      }>;
      const active = records.filter((entry) => entry.deactivatedAt === null);
      expect(active).toHaveLength(1);
      expect(active[0]?.userId).toBe('exclusivity-rep-b-id');
      const repARecord = records.find(
        (entry) => entry.userId === EXCLUSIVITY_REP_A_USER_ID,
      );
      expect(repARecord?.deactivatedAt).not.toBeNull();
    });

    it('reactivating a deactivated representative re-applies exclusivity (spec: Reactivating a deactivated representative re-applies exclusivity)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(
          `/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives/${EXCLUSIVITY_REP_A_USER_ID}/reactivate`,
        )
        .expect(200);
      expect(response.body).not.toHaveProperty('warning');

      const representatives = await agent
        .get(`/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives`)
        .expect(200);
      const records = representatives.body as Array<{
        userId: string;
        deactivatedAt: string | null;
      }>;
      const active = records.filter((entry) => entry.deactivatedAt === null);
      expect(active).toHaveLength(1);
      expect(active[0]?.userId).toBe(EXCLUSIVITY_REP_A_USER_ID);
    });

    it('activating an already-active-elsewhere representative succeeds with a warning (spec: Activating a representative already active elsewhere succeeds with a warning)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${EXCLUSIVITY_COMMUNITY_2_ID}/representatives`)
        .send({ userId: EXCLUSIVITY_REP_A_USER_ID })
        .expect(201);

      expect(response.body).toMatchObject({
        warning: {
          code: 'REPRESENTATIVE_IN_MULTIPLE_COMMUNITIES',
          communityCount: 2,
        },
      });

      const community1Reps = await agent
        .get(`/communities/${EXCLUSIVITY_COMMUNITY_1_ID}/representatives`)
        .expect(200);
      const activeInC1 = (
        community1Reps.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find(
        (entry) =>
          entry.userId === EXCLUSIVITY_REP_A_USER_ID &&
          entry.deactivatedAt === null,
      );
      expect(activeInC1).toBeDefined();
    });
  });

  describe('Reactivation rejected for a soft-deleted user (tasks.md 11.5, spec: Reactivation rejected for a soft-deleted user)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'softdel-user-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // this id is used as a real path target below.
    const SOFTDEL_USER_COMMUNITY_ID = '00000000-0000-7000-8000-000000000057';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — both are real DELETE/PATCH /users/:id AND
    // .../representatives|technicians/:userId targets below (see
    // users.e2e-spec.ts for the convention). The admin id above never
    // reaches /users/:id, so it stays a plain placeholder.
    const SOFTDEL_USER_REP_USER_ID = '00000000-0000-7000-8000-000000000045';
    const SOFTDEL_USER_TECH_USER_ID = '00000000-0000-7000-8000-000000000044';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'softdel-user-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const rep = await buildSeedUser({
        id: SOFTDEL_USER_REP_USER_ID,
        email: 'softdel-user-rep@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const tech = await buildSeedUser({
        id: SOFTDEL_USER_TECH_USER_ID,
        email: 'softdel-user-tech@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community = buildCommunity({ id: SOFTDEL_USER_COMMUNITY_ID });
      ({ app } = await buildApp({
        users: [admin, rep, tech],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects reactivating a representative assignment whose user was soft-deleted', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${SOFTDEL_USER_COMMUNITY_ID}/representatives`)
        .send({ userId: SOFTDEL_USER_REP_USER_ID })
        .expect(201);
      await agent
        .delete(
          `/communities/${SOFTDEL_USER_COMMUNITY_ID}/representatives/${SOFTDEL_USER_REP_USER_ID}`,
        )
        .expect(204);

      await agent.delete(`/users/${SOFTDEL_USER_REP_USER_ID}`).expect(204);

      const reactivateResponse = await agent
        .post(
          `/communities/${SOFTDEL_USER_COMMUNITY_ID}/representatives/${SOFTDEL_USER_REP_USER_ID}/reactivate`,
        )
        .expect(404);
      // spec: "404 and 400 responses on assignment routes are unaffected" —
      // no `code` field added by this requirement.
      expect(reactivateResponse.body).not.toHaveProperty('code');

      const representatives = await agent
        .get(`/communities/${SOFTDEL_USER_COMMUNITY_ID}/representatives`)
        .expect(200);
      const record = (
        representatives.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === SOFTDEL_USER_REP_USER_ID);
      expect(record?.deactivatedAt).not.toBeNull();
    });

    it('rejects reactivating a technician assignment whose user was soft-deleted', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${SOFTDEL_USER_COMMUNITY_ID}/technicians`)
        .send({ userId: SOFTDEL_USER_TECH_USER_ID })
        .expect(201);
      await agent
        .delete(
          `/communities/${SOFTDEL_USER_COMMUNITY_ID}/technicians/${SOFTDEL_USER_TECH_USER_ID}`,
        )
        .expect(204);

      await agent.delete(`/users/${SOFTDEL_USER_TECH_USER_ID}`).expect(204);

      const reactivateResponse = await agent
        .post(
          `/communities/${SOFTDEL_USER_COMMUNITY_ID}/technicians/${SOFTDEL_USER_TECH_USER_ID}/reactivate`,
        )
        .expect(404);
      expect(reactivateResponse.body).not.toHaveProperty('code');

      const technicians = await agent
        .get(`/communities/${SOFTDEL_USER_COMMUNITY_ID}/technicians`)
        .expect(200);
      const record = (
        technicians.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === SOFTDEL_USER_TECH_USER_ID);
      expect(record?.deactivatedAt).not.toBeNull();
    });
  });

  describe('Ineligible-role 409 on reactivate (tasks.md 1.5 checkpoint, design.md Open Question 1)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'reactivate-ineligible-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // this id is used as a real path target below.
    const REACTIVATE_INELIGIBLE_COMMUNITY_ID =
      '00000000-0000-7000-8000-000000000058';
    const REACTIVATE_INELIGIBLE_REP_USER_ID =
      '00000000-0000-7000-8000-000000000043';
    const REACTIVATE_INELIGIBLE_TECH_USER_ID =
      '00000000-0000-7000-8000-000000000042';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'reactivate-ineligible-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      // uuid-path-validation branch: well-formed UUIDs — both are real
      // PATCH /users/:id AND .../representatives|technicians/:userId
      // targets below (see users.e2e-spec.ts for the convention).
      const rep = await buildSeedUser({
        id: REACTIVATE_INELIGIBLE_REP_USER_ID,
        email: 'reactivate-ineligible-rep@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const tech = await buildSeedUser({
        id: REACTIVATE_INELIGIBLE_TECH_USER_ID,
        email: 'reactivate-ineligible-tech@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community = buildCommunity({
        id: REACTIVATE_INELIGIBLE_COMMUNITY_ID,
      });
      ({ app } = await buildApp({
        users: [admin, rep, tech],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    // design.md Open Question 1 checkpoint: IneligibleRoleError IS reachable
    // on reactivate — ReactivateRepresentativeUseCase/ReactivateTechnicianUseCase
    // both call assertEligibleFor(user.role, kind) AFTER re-reading the
    // user's CURRENT global role, so a role change while the assignment is
    // deactivated (allowed — "Accepted eligibility drift" only covers an
    // ACTIVE assignment) surfaces as a 409 on the next reactivate attempt.
    it('rejects reactivating a representative assignment whose user role drifted away from COMMUNITY_REPRESENTATIVE while deactivated', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(
          `/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/representatives`,
        )
        .send({ userId: REACTIVATE_INELIGIBLE_REP_USER_ID })
        .expect(201);
      await agent
        .delete(
          `/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/representatives/${REACTIVATE_INELIGIBLE_REP_USER_ID}`,
        )
        .expect(204);
      await agent
        .patch(`/users/${REACTIVATE_INELIGIBLE_REP_USER_ID}`)
        .send({ role: 'MANAGER' })
        .expect(200);

      const response = await agent
        .post(
          `/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/representatives/${REACTIVATE_INELIGIBLE_REP_USER_ID}/reactivate`,
        )
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'INELIGIBLE_ROLE',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );
    });

    it('rejects reactivating a technician assignment whose user role drifted away from MAINTENANCE_TECHNICIAN while deactivated', async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/technicians`)
        .send({ userId: REACTIVATE_INELIGIBLE_TECH_USER_ID })
        .expect(201);
      await agent
        .delete(
          `/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/technicians/${REACTIVATE_INELIGIBLE_TECH_USER_ID}`,
        )
        .expect(204);
      await agent
        .patch(`/users/${REACTIVATE_INELIGIBLE_TECH_USER_ID}`)
        .send({ role: 'MANAGER' })
        .expect(200);

      const response = await agent
        .post(
          `/communities/${REACTIVATE_INELIGIBLE_COMMUNITY_ID}/technicians/${REACTIVATE_INELIGIBLE_TECH_USER_ID}/reactivate`,
        )
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
        code: 'INELIGIBLE_ROLE',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );
    });
  });

  describe("Accepted eligibility drift (tasks.md 11.6, spec: Changing an actively-assigned user's role leaves the assignment untouched)", () => {
    let app: INestApplication<App>;
    const adminEmail = 'drift-admin@example.com';
    // uuid-path-validation branch: well-formed UUID, not a human-readable
    // placeholder — :id is validated as a UUID (INVALID_COMMUNITY_ID) and
    // this id is used as a real path target below.
    const DRIFT_COMMUNITY_ID = '00000000-0000-7000-8000-000000000059';
    // uuid-path-validation branch: well-formed UUID — a real PATCH
    // /users/:id AND .../representatives/:userId target below (see
    // users.e2e-spec.ts for the convention).
    const DRIFT_REP_USER_ID = '00000000-0000-7000-8000-000000000046';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'drift-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const rep = await buildSeedUser({
        id: DRIFT_REP_USER_ID,
        email: 'drift-rep@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const community = buildCommunity({ id: DRIFT_COMMUNITY_ID });
      ({ app } = await buildApp({
        users: [admin, rep],
        communities: [community],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it("changing the active representative's global role via /users leaves the assignment active and unchanged", async () => {
      const agent = await loginAgent(app, adminEmail);

      await agent
        .post(`/communities/${DRIFT_COMMUNITY_ID}/representatives`)
        .send({ userId: DRIFT_REP_USER_ID })
        .expect(201);

      await agent
        .patch(`/users/${DRIFT_REP_USER_ID}`)
        .send({ role: 'MANAGER' })
        .expect(200);

      const representatives = await agent
        .get(`/communities/${DRIFT_COMMUNITY_ID}/representatives`)
        .expect(200);
      const record = (
        representatives.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === DRIFT_REP_USER_ID);
      expect(record).toBeDefined();
      expect(record?.deactivatedAt).toBeNull();
    });
  });

  describe('Anonymous and non-admin access control on every /communities route (tasks.md 11.7, authorization spec)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'guard-admin@example.com';
    const nonAdminEmail = 'guard-manager@example.com';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — :id/:userId are validated as UUIDs
    // (INVALID_COMMUNITY_ID/INVALID_USER_ID) and these ids are used as real
    // path targets in the `routes` table below.
    const GUARD_COMMUNITY_ID = '00000000-0000-7000-8000-000000000060';
    const GUARD_REP_USER_ID = '00000000-0000-7000-8000-000000000061';
    const GUARD_TECH_USER_ID = '00000000-0000-7000-8000-000000000062';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'guard-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const nonAdmin = await buildSeedUser({
        id: 'guard-manager-id',
        email: nonAdminEmail,
        role: 'MANAGER',
      });
      const repUser = await buildSeedUser({
        id: GUARD_REP_USER_ID,
        email: 'guard-rep-target@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const techUser = await buildSeedUser({
        id: GUARD_TECH_USER_ID,
        email: 'guard-tech-target@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community = buildCommunity({ id: GUARD_COMMUNITY_ID });
      const repAssignment = buildRepresentative({
        id: 'guard-rep-assignment-id',
        communityId: GUARD_COMMUNITY_ID,
        userId: GUARD_REP_USER_ID,
      });
      const techAssignment = buildTechnician({
        id: 'guard-tech-assignment-id',
        communityId: GUARD_COMMUNITY_ID,
        userId: GUARD_TECH_USER_ID,
      });
      ({ app } = await buildApp({
        users: [admin, nonAdmin, repUser, techUser],
        communities: [community],
        representatives: [repAssignment],
        technicians: [techAssignment],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    const routes = [
      ['POST', '/communities'],
      ['GET', '/communities'],
      ['PATCH', `/communities/${GUARD_COMMUNITY_ID}`],
      ['DELETE', `/communities/${GUARD_COMMUNITY_ID}`],
      ['GET', `/communities/${GUARD_COMMUNITY_ID}/representatives`],
      ['POST', `/communities/${GUARD_COMMUNITY_ID}/representatives`],
      [
        'DELETE',
        `/communities/${GUARD_COMMUNITY_ID}/representatives/${GUARD_REP_USER_ID}`,
      ],
      [
        'POST',
        `/communities/${GUARD_COMMUNITY_ID}/representatives/${GUARD_REP_USER_ID}/reactivate`,
      ],
      ['GET', `/communities/${GUARD_COMMUNITY_ID}/technicians`],
      ['POST', `/communities/${GUARD_COMMUNITY_ID}/technicians`],
      [
        'DELETE',
        `/communities/${GUARD_COMMUNITY_ID}/technicians/${GUARD_TECH_USER_ID}`,
      ],
      [
        'POST',
        `/communities/${GUARD_COMMUNITY_ID}/technicians/${GUARD_TECH_USER_ID}/reactivate`,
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
            userId: 'irrelevant',
            name: 'x',
            address: 'x',
            locale: 'en',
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
    // check" — 401 on every /communities route, no session cookie at all.
    it.each(routes)('anonymous %s %s -> 401', async (method, path) => {
      const req = request(app.getHttpServer());
      const response = await sendRoute(req, method, path);
      expect(response.status).toBe(401);
    });

    // authorization spec: "Non-admin role is rejected" — 403 on every
    // /communities route for an authenticated non-SYSTEM_ADMIN caller.
    it.each(routes)('non-admin %s %s -> 403', async (method, path) => {
      const agent = await loginAgent(app, nonAdminEmail);
      const response = await sendRoute(agent, method, path);
      expect(response.status).toBe(403);
    });

    it('SYSTEM_ADMIN is permitted through the guard (authorization spec: SYSTEM_ADMIN is permitted)', async () => {
      const agent = await loginAgent(app, adminEmail);
      await agent.get('/communities').expect(200);
    });
  });

  describe('Multiple technicians, no exclusivity (tasks.md 11.8)', () => {
    let app: INestApplication<App>;
    const adminEmail = 'multi-tech-admin@example.com';
    // uuid-path-validation branch: well-formed UUIDs, not human-readable
    // placeholders — see the CRUD describe block above. The technician
    // user ids below never reach :userId in this block (body-only, no
    // DELETE/reactivate call), so they stay plain placeholders.
    const MULTI_TECH_COMMUNITY_1_ID = '00000000-0000-7000-8000-000000000063';
    const MULTI_TECH_COMMUNITY_2_ID = '00000000-0000-7000-8000-000000000064';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'multi-tech-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const techA = await buildSeedUser({
        id: 'multi-tech-a-id',
        email: 'multi-tech-a@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const techB = await buildSeedUser({
        id: 'multi-tech-b-id',
        email: 'multi-tech-b@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community1 = buildCommunity({ id: MULTI_TECH_COMMUNITY_1_ID });
      const community2 = buildCommunity({ id: MULTI_TECH_COMMUNITY_2_ID });
      ({ app } = await buildApp({
        users: [admin, techA, techB],
        communities: [community1, community2],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('multiple technicians remain active simultaneously in the same community, no warning (spec: Multiple technicians active in the same community)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const responseA = await agent
        .post(`/communities/${MULTI_TECH_COMMUNITY_1_ID}/technicians`)
        .send({ userId: 'multi-tech-a-id' })
        .expect(201);
      expect(responseA.body).not.toHaveProperty('warning');

      const responseB = await agent
        .post(`/communities/${MULTI_TECH_COMMUNITY_1_ID}/technicians`)
        .send({ userId: 'multi-tech-b-id' })
        .expect(201);
      expect(responseB.body).not.toHaveProperty('warning');

      const technicians = await agent
        .get(`/communities/${MULTI_TECH_COMMUNITY_1_ID}/technicians`)
        .expect(200);
      const active = (
        technicians.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).filter((entry) => entry.deactivatedAt === null);
      expect(active.map((entry) => entry.userId).sort()).toEqual(
        ['multi-tech-a-id', 'multi-tech-b-id'].sort(),
      );
    });

    it('the same technician is active across multiple communities, no warning in either response (spec: Same technician active across multiple communities)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const response = await agent
        .post(`/communities/${MULTI_TECH_COMMUNITY_2_ID}/technicians`)
        .send({ userId: 'multi-tech-a-id' })
        .expect(201);
      expect(response.body).not.toHaveProperty('warning');

      const techniciansC1 = await agent
        .get(`/communities/${MULTI_TECH_COMMUNITY_1_ID}/technicians`)
        .expect(200);
      const activeC1 = (
        techniciansC1.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === 'multi-tech-a-id');
      expect(activeC1?.deactivatedAt).toBeNull();

      const techniciansC2 = await agent
        .get(`/communities/${MULTI_TECH_COMMUNITY_2_ID}/technicians`)
        .expect(200);
      const activeC2 = (
        techniciansC2.body as Array<{
          userId: string;
          deactivatedAt: string | null;
        }>
      ).find((entry) => entry.userId === 'multi-tech-a-id');
      expect(activeC2?.deactivatedAt).toBeNull();
    });
  });

  describe('Delete blocked by active inspectable elements (tasks.md 10.3, community-management spec: Soft-Delete Community)', () => {
    let app: INestApplication<App>;
    let communityRepository: InMemoryCommunityRepository;
    const adminEmail = 'ie-block-admin@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'ie-block-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      ({ app, communityRepository } = await buildApp({ users: [admin] }));
    });

    afterAll(async () => {
      await app.close();
    });

    it('refuses to delete a community with an active element attached, deletedAt stays null, no element is modified (spec: Delete refused while an active element is attached)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const community = await agent
        .post('/communities')
        .send({
          name: 'Blocked Community',
          address: '1 Blocked Ave',
          locale: 'en',
        })
        .expect(201);
      const communityId = (community.body as { id: string }).id;

      const createdElement = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor bloque',
          location: 'Portal 1',
          installedAt: '2026-01-10',
        })
        .expect(201);
      const elementId = (createdElement.body as { id: string }).id;

      const response = await agent
        .delete(`/communities/${communityId}`)
        .expect(409);

      // tasks.md 10.3: body.code asserted for COMMUNITY_HAS_ACTIVE_ELEMENTS.
      expect(response.body).toMatchObject({
        statusCode: 409,
        code: 'COMMUNITY_HAS_ACTIVE_ELEMENTS',
      });
      expect(typeof (response.body as { message: unknown }).message).toBe(
        'string',
      );

      // Community's deletedAt MUST remain null.
      const communityAfterAttempt =
        await communityRepository.findById(communityId);
      expect(communityAfterAttempt).not.toBeNull();
      expect(communityAfterAttempt?.deletedAt).toBeNull();

      // A refused delete attempt MUST NOT modify any element record.
      const elementsAfterAttempt = await agent
        .get(`/communities/${communityId}/inspectable-elements`)
        .expect(200);
      const elementAfterAttempt = (
        elementsAfterAttempt.body as Array<{
          id: string;
          name: string;
          location: string;
        }>
      ).find((element) => element.id === elementId);
      expect(elementAfterAttempt).toMatchObject({
        id: elementId,
        name: 'Extintor bloque',
        location: 'Portal 1',
      });
    });

    it('succeeds once every active element has been soft-deleted (spec: Delete succeeds after soft-deleting every active element)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const community = await agent
        .post('/communities')
        .send({
          name: 'Clearable Community',
          address: '2 Clearable Ave',
          locale: 'en',
        })
        .expect(201);
      const communityId = (community.body as { id: string }).id;

      const elementA = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor A',
          location: 'Zone A',
          installedAt: '2026-01-10',
        })
        .expect(201);
      const elementB = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor B',
          location: 'Zone B',
          installedAt: '2026-01-10',
        })
        .expect(201);

      await agent.delete(`/communities/${communityId}`).expect(409);

      await agent
        .delete(
          `/communities/${communityId}/inspectable-elements/${(elementA.body as { id: string }).id}`,
        )
        .expect(204);
      await agent
        .delete(
          `/communities/${communityId}/inspectable-elements/${(elementB.body as { id: string }).id}`,
        )
        .expect(204);

      await agent.delete(`/communities/${communityId}`).expect(204);

      const communityAfterDelete =
        await communityRepository.findById(communityId);
      expect(communityAfterDelete).toBeNull();
    });

    it('succeeds when the community only has soft-deleted elements attached (spec: Soft-deleted elements do not block deletion)', async () => {
      const agent = await loginAgent(app, adminEmail);

      const community = await agent
        .post('/communities')
        .send({
          name: 'Pre-cleared Community',
          address: '3 Pre-cleared Ave',
          locale: 'en',
        })
        .expect(201);
      const communityId = (community.body as { id: string }).id;

      const element = await agent
        .post(`/communities/${communityId}/inspectable-elements`)
        .send({
          elementType: 'EXTINGUISHER',
          name: 'Extintor pre-cleared',
          location: 'Zone C',
          installedAt: '2026-01-10',
        })
        .expect(201);

      // The element is soft-deleted BEFORE any delete attempt on the
      // community — it must never have counted against the block.
      await agent
        .delete(
          `/communities/${communityId}/inspectable-elements/${(element.body as { id: string }).id}`,
        )
        .expect(204);

      await agent.delete(`/communities/${communityId}`).expect(204);

      const communityAfterDelete =
        await communityRepository.findById(communityId);
      expect(communityAfterDelete).toBeNull();
    });
  });

  // uuid-path-validation branch: :id and :userId are validated as UUIDs
  // (INVALID_COMMUNITY_ID / INVALID_USER_ID) on every route of
  // CommunityController that takes them, matching the :elementId /
  // :communityId pattern already wired on InspectableElementController
  // (commits dbdc07b, 01c9ac8) and on UsersController's :id (commit
  // 01ef0ae).
  describe('UUID path param validation on :id and :userId', () => {
    let app: INestApplication<App>;
    const adminEmail = 'uuidval-admin@example.com';
    // uuid-path-validation branch: well-formed UUIDs — a real, seeded
    // community with active representative/technician assignments, used
    // as the VALID half of each malformed-id case below (so only the
    // param under test is malformed).
    const UUIDVAL_COMMUNITY_ID = '00000000-0000-7000-8000-000000000065';
    const UUIDVAL_REP_USER_ID = '00000000-0000-7000-8000-000000000066';
    const UUIDVAL_TECH_USER_ID = '00000000-0000-7000-8000-000000000067';
    const MALFORMED_ID = 'not-a-uuid';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'uuidval-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const rep = await buildSeedUser({
        id: UUIDVAL_REP_USER_ID,
        email: 'uuidval-rep@example.com',
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      const tech = await buildSeedUser({
        id: UUIDVAL_TECH_USER_ID,
        email: 'uuidval-tech@example.com',
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const community = buildCommunity({ id: UUIDVAL_COMMUNITY_ID });
      const repAssignment = buildRepresentative({
        id: 'uuidval-rep-assignment-id',
        communityId: UUIDVAL_COMMUNITY_ID,
        userId: UUIDVAL_REP_USER_ID,
      });
      const techAssignment = buildTechnician({
        id: 'uuidval-tech-assignment-id',
        communityId: UUIDVAL_COMMUNITY_ID,
        userId: UUIDVAL_TECH_USER_ID,
      });
      ({ app } = await buildApp({
        users: [admin, rep, tech],
        communities: [community],
        representatives: [repAssignment],
        technicians: [techAssignment],
      }));
    });

    afterAll(async () => {
      await app.close();
    });

    function sendRequest(
      agent: ReturnType<typeof request>,
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
      path: string,
      body?: Record<string, unknown>,
    ) {
      switch (method) {
        case 'GET':
          return agent.get(path);
        case 'POST':
          return agent.post(path).send(body ?? {});
        case 'PATCH':
          return agent.patch(path).send(body ?? {});
        case 'DELETE':
          return agent.delete(path);
      }
    }

    // Every route on CommunityController that takes :id, with a
    // malformed :id and an otherwise-valid :userId (where the route has
    // one) — isolates the :id pipe as the only invalid param.
    const communityIdRoutes = [
      ['PATCH', `/communities/${MALFORMED_ID}`, { name: 'Ghost' }],
      ['DELETE', `/communities/${MALFORMED_ID}`, undefined],
      ['GET', `/communities/${MALFORMED_ID}/representatives`, undefined],
      [
        'POST',
        `/communities/${MALFORMED_ID}/representatives`,
        { userId: UUIDVAL_REP_USER_ID },
      ],
      [
        'DELETE',
        `/communities/${MALFORMED_ID}/representatives/${UUIDVAL_REP_USER_ID}`,
        undefined,
      ],
      [
        'POST',
        `/communities/${MALFORMED_ID}/representatives/${UUIDVAL_REP_USER_ID}/reactivate`,
        undefined,
      ],
      ['GET', `/communities/${MALFORMED_ID}/technicians`, undefined],
      [
        'POST',
        `/communities/${MALFORMED_ID}/technicians`,
        { userId: UUIDVAL_TECH_USER_ID },
      ],
      [
        'DELETE',
        `/communities/${MALFORMED_ID}/technicians/${UUIDVAL_TECH_USER_ID}`,
        undefined,
      ],
      [
        'POST',
        `/communities/${MALFORMED_ID}/technicians/${UUIDVAL_TECH_USER_ID}/reactivate`,
        undefined,
      ],
    ] as const;

    it.each(communityIdRoutes)(
      'rejects a malformed :id on %s %s with 400 INVALID_COMMUNITY_ID, not a 404',
      async (method, path, body) => {
        const agent = await loginAgent(app, adminEmail);

        const response = await sendRequest(agent, method, path, body);

        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({
          statusCode: 400,
          code: 'INVALID_COMMUNITY_ID',
        });
      },
    );

    // Every route on CommunityController that takes :userId, with a
    // well-formed :id and a malformed :userId — isolates the :userId
    // pipe as the only invalid param.
    const userIdRoutes = [
      [
        'DELETE',
        `/communities/${UUIDVAL_COMMUNITY_ID}/representatives/${MALFORMED_ID}`,
      ],
      [
        'POST',
        `/communities/${UUIDVAL_COMMUNITY_ID}/representatives/${MALFORMED_ID}/reactivate`,
      ],
      [
        'DELETE',
        `/communities/${UUIDVAL_COMMUNITY_ID}/technicians/${MALFORMED_ID}`,
      ],
      [
        'POST',
        `/communities/${UUIDVAL_COMMUNITY_ID}/technicians/${MALFORMED_ID}/reactivate`,
      ],
    ] as const;

    it.each(userIdRoutes)(
      'rejects a malformed :userId on %s %s with 400 INVALID_USER_ID, not a 404',
      async (method, path) => {
        const agent = await loginAgent(app, adminEmail);

        const response = await sendRequest(agent, method, path);

        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({
          statusCode: 400,
          code: 'INVALID_USER_ID',
        });
      },
    );

    // uuid-path-validation branch: guards run before param pipes, so an
    // unauthenticated request with a malformed :id or :userId still gets
    // 401, never the 400 that a would-be INVALID_COMMUNITY_ID /
    // INVALID_USER_ID pipe error would produce for an authenticated
    // caller (mirrors inspectable-element.e2e-spec.ts commit 01c9ac8 and
    // users.e2e-spec.ts commit 01ef0ae).
    it('anonymous DELETE /communities/not-a-uuid/representatives/not-a-uuid -> 401, not 400', async () => {
      const req = request(app.getHttpServer());

      const response = await req.delete(
        `/communities/${MALFORMED_ID}/representatives/${MALFORMED_ID}`,
      );

      expect(response.status).toBe(401);
    });
  });
});
