import { INestApplication } from '@nestjs/common';
import type { ElementType } from '@sf-manager/validation';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import * as argon2 from 'argon2';
import * as fs from 'node:fs';
import * as path from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { REVIEWER_SIGNATURE_REPOSITORY } from '../src/modules/reviewer-signature/application/ports/reviewer-signature.repository.port';
import { InMemoryReviewerSignatureRepository } from '../src/modules/reviewer-signature/application/use-cases/testing/in-memory-reviewer-signature.repository';
import { seedSignatures } from '../src/modules/reviewer-signature/application/use-cases/testing/seed-signatures';
import { FILE_STORAGE } from '../src/shared/application/ports/file-storage.port';
import { InMemoryFileStorage } from '../src/shared/testing/in-memory-file-storage';
import { pngHeader } from '../src/modules/organization-profile/domain/testing/logo-fixtures';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { LOGIN_FAILURE_LIMITER } from '../src/modules/auth/application/ports/login-failure-limiter.port';
import { InMemoryLoginFailureLimiter } from '../src/modules/auth/application/use-cases/testing/in-memory-login-failure-limiter';
import { getLoginEmailRateLimitConfig } from '../src/modules/auth/infrastructure/config/login-rate-limit.config';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/persistence/prisma.service';
import { USER_REPOSITORY } from '../src/modules/users/application/ports/user.repository.port';
import {
  TOKEN_DENYLIST,
  type TokenDenylist,
} from '../src/modules/auth/application/ports/token-denylist.port';
import { REFRESH_TOKEN_STORE } from '../src/modules/auth/application/ports/refresh-token-store.port';
import { InMemoryRefreshTokenStore } from '../src/modules/auth/application/services/testing/in-memory-refresh-token-store';
import { CHECKLIST_QUESTION_REPOSITORY } from '../src/modules/checklist-question/application/ports/checklist-question.repository.port';
import { DRAFT_SELECTION_CLEANER } from '../src/modules/checklist-question/application/ports/draft-selection-cleaner.port';
import { InMemoryChecklistQuestionRepository } from '../src/modules/checklist-question/application/use-cases/testing/in-memory-checklist-question.repository';
import { REVIEW_TEMPLATE_REPOSITORY } from '../src/modules/review-template/application/ports/review-template.repository.port';
import { InMemoryReviewTemplateRepository } from '../src/modules/review-template/application/use-cases/testing/in-memory-review-template.repository';
import { COMMUNITY_REPOSITORY } from '../src/modules/community/application/ports/community.repository.port';
import { InMemoryCommunityRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community.repository';
import { COMMUNITY_TECHNICIAN_REPOSITORY } from '../src/modules/community/application/ports/community-technician.repository.port';
import { InMemoryCommunityTechnicianRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community-technician.repository';
import { ReviewSession } from '../src/modules/review-session/domain/review-session.entity';
import { COMMUNITY_REPRESENTATIVE_REPOSITORY } from '../src/modules/community/application/ports/community-representative.repository.port';
import { InMemoryCommunityRepresentativeRepository } from '../src/modules/community/application/use-cases/testing/in-memory-community-representative.repository';
import {
  INSPECTABLE_ELEMENT_COUNTER,
  type InspectableElementCounter,
} from '../src/modules/community/application/ports/inspectable-element-counter.port';
import { INSPECTABLE_ELEMENT_REPOSITORY } from '../src/modules/inspectable-element/application/ports/inspectable-element.repository.port';
import { InMemoryInspectableElementRepository } from '../src/modules/inspectable-element/application/use-cases/testing/in-memory-inspectable-element.repository';
import { REVIEW_SESSION_REPOSITORY } from '../src/modules/review-session/application/ports/review-session.repository.port';
import { InMemoryReviewSessionRepository } from '../src/modules/review-session/application/use-cases/testing/in-memory-review-session.repository';
import { REVIEW_PHOTO_REPOSITORY } from '../src/modules/review-session/application/ports/review-photo.repository.port';
import { InMemoryReviewPhotoRepository } from '../src/modules/review-session/application/use-cases/testing/in-memory-review-photo.repository';
import {
  USER_DIRECTORY,
  type UserDirectory,
} from '../src/modules/review-session/application/ports/user-directory.port';
import { UserNotActiveError } from '../src/modules/users/domain/errors/user-not-active.error';
import { User } from '../src/modules/users/domain/user.entity';
import { InMemoryUserRepository } from '../src/modules/users/application/use-cases/testing/in-memory-user.repository';
import type { Role } from '../src/modules/users/domain/role';
import { REVIEW_DOCUMENT_NAME_DIRECTORY } from '../src/modules/review-session/application/ports/review-document-name-directory.port';
import { InMemoryReviewDocumentNameDirectory } from '../src/modules/review-session/application/use-cases/testing/in-memory-review-document-name-directory';
import { ORGANIZATION_PROFILE_REPOSITORY } from '../src/modules/organization-profile/application/ports/organization-profile.repository.port';
import { InMemoryOrganizationProfileRepository } from '../src/modules/organization-profile/application/use-cases/testing/in-memory-organization-profile.repository';

// review-history-company-scope/design.md Decision 1/5: e2e's own
// UserDirectory double, backed by the SAME InMemoryUserRepository this
// suite already seeds — real DB access is stubbed out (PrismaService below)
// so the real PrismaUserDirectory cannot run here.
class InMemoryUserRepositoryBackedUserDirectory implements UserDirectory {
  constructor(private readonly users: InMemoryUserRepository) {}

  async findMaintenanceCompanyId(userId: string): Promise<string | null> {
    const user = await this.users.findById(userId);
    return user?.maintenanceCompanyId ?? null;
  }

  // review-history-company-scope/design.md Decision 5/8: this e2e double
  // doesn't need the port's soft-delete-INCLUSIVE guarantee — this suite
  // doesn't exercise review-history routes — so `findById` (active users
  // only) is sufficient here. Kept in sync with review-history.e2e-spec.ts's
  // identical double so this class never silently drifts out of `UserDirectory`
  // conformance again (isolatedModules doesn't type-check `implements` here).
  async findEmailsByIds(
    userIds: readonly string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    for (const userId of new Set(userIds)) {
      const user = await this.users.findById(userId);
      if (user) {
        result.set(userId, user.email);
      }
    }
    return result;
  }

  // signer-name S5: the performer's current full name, read on completion.
  // Soft-delete-inclusive, like the real adapter (EN-294).
  findFullNameById(userId: string): Promise<string | null> {
    return Promise.resolve(this.users.storedUser(userId)?.fullName ?? null);
  }
}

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

// design.md Decision 6 (checklist-management): the real
// PrismaDraftSelectionCleaner raw-SQLs "ReviewTemplate" through
// PrismaService, stubbed out here exactly like review-template.e2e-spec.ts —
// no draft-selection scenario is exercised by this suite, but
// ChecklistQuestionModule requires the binding to resolve at all.
class InMemoryDraftSelectionCleaner {
  removeQuestionFromDrafts(): Promise<void> {
    return Promise.resolve();
  }
}

// community/design.md Decision 4: owned by `community`, never touched in
// this suite's scenarios (no community soft-delete flow is exercised) —
// stubbed to avoid a real Prisma dependency, mirroring the `PrismaService`
// stub below.
class FakeInspectableElementCounter implements InspectableElementCounter {
  countActiveByCommunity(): Promise<number> {
    return Promise.resolve(0);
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
    deletedAt: null,
  });
}

interface BuiltApp {
  app: INestApplication<App>;
  questionRepository: InMemoryChecklistQuestionRepository;
  templateRepository: InMemoryReviewTemplateRepository;
  communityRepository: InMemoryCommunityRepository;
  technicianRepository: InMemoryCommunityTechnicianRepository;
  representativeRepository: InMemoryCommunityRepresentativeRepository;
  elementRepository: InMemoryInspectableElementRepository;
  sessionRepository: InMemoryReviewSessionRepository;
  signatures: InMemoryReviewerSignatureRepository;
  fileStorage: InMemoryFileStorage;
}

async function buildApp(seed: { users?: User[] }): Promise<BuiltApp> {
  const userRepository = new InMemoryUserRepository();
  for (const user of seed.users ?? []) {
    userRepository.seed(user);
  }

  const questionRepository = new InMemoryChecklistQuestionRepository();
  const templateRepository = new InMemoryReviewTemplateRepository(
    questionRepository,
  );
  const communityRepository = new InMemoryCommunityRepository();
  const technicianRepository = new InMemoryCommunityTechnicianRepository();
  const representativeRepository =
    new InMemoryCommunityRepresentativeRepository();
  const elementRepository = new InMemoryInspectableElementRepository();
  const sessionRepository = new InMemoryReviewSessionRepository();
  const tokenDenylist = new InMemoryTokenDenylist();
  // Completing a session needs the performer's signature: every seeded user
  // starts with one registered (reviewer-signature T2).
  const signatures = new InMemoryReviewerSignatureRepository();
  const fileStorage = new InMemoryFileStorage();
  await seedSignatures(
    fileStorage,
    signatures,
    (seed.users ?? []).map((user) => user.id),
  );

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(USER_REPOSITORY)
    .useValue(userRepository)
    .overrideProvider(TOKEN_DENYLIST)
    .useValue(tokenDenylist)
    .overrideProvider(REFRESH_TOKEN_STORE)
    .useFactory({ factory: () => new InMemoryRefreshTokenStore() })
    .overrideProvider(CHECKLIST_QUESTION_REPOSITORY)
    .useValue(questionRepository)
    .overrideProvider(REVIEW_TEMPLATE_REPOSITORY)
    .useValue(templateRepository)
    .overrideProvider(DRAFT_SELECTION_CLEANER)
    .useValue(new InMemoryDraftSelectionCleaner())
    .overrideProvider(COMMUNITY_REPOSITORY)
    .useValue(communityRepository)
    .overrideProvider(COMMUNITY_TECHNICIAN_REPOSITORY)
    .useValue(technicianRepository)
    .overrideProvider(COMMUNITY_REPRESENTATIVE_REPOSITORY)
    .useValue(representativeRepository)
    .overrideProvider(INSPECTABLE_ELEMENT_COUNTER)
    .useValue(new FakeInspectableElementCounter())
    .overrideProvider(INSPECTABLE_ELEMENT_REPOSITORY)
    .useValue(elementRepository)
    .overrideProvider(REVIEW_SESSION_REPOSITORY)
    .useValue(sessionRepository)
    // EN-164: discard reads the session's photo keys; the real adapter
    // would need the stubbed Prisma.
    .overrideProvider(REVIEW_PHOTO_REPOSITORY)
    .useValue(new InMemoryReviewPhotoRepository(sessionRepository))
    .overrideProvider(REVIEWER_SIGNATURE_REPOSITORY)
    .useValue(signatures)
    .overrideProvider(FILE_STORAGE)
    .useValue(fileStorage)
    .overrideProvider(USER_DIRECTORY)
    .useValue(new InMemoryUserRepositoryBackedUserDirectory(userRepository))
    // label-snapshot S2: completing reads the document's labels.
    .overrideProvider(REVIEW_DOCUMENT_NAME_DIRECTORY)
    .useValue(new InMemoryReviewDocumentNameDirectory())
    .overrideProvider(ORGANIZATION_PROFILE_REPOSITORY)
    .useValue(new InMemoryOrganizationProfileRepository())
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
    questionRepository,
    templateRepository,
    communityRepository,
    technicianRepository,
    representativeRepository,
    elementRepository,
    sessionRepository,
    signatures,
    fileStorage,
  };
}

async function loginAgent(app: INestApplication<App>, email: string) {
  const agent = request.agent(app.getHttpServer());
  await agent
    .post('/auth/login')
    .send({ email, password: DEFAULT_PASSWORD })
    .expect(200);
  return agent;
}

type Agent = ReturnType<typeof request.agent>;

interface CommunityBody {
  id: string;
  name: string;
}

async function createCommunity(
  adminAgent: Agent,
  label: string,
): Promise<CommunityBody> {
  const response = await adminAgent
    .post('/communities')
    .send({ name: label, address: 'Carrer Major 1, Girona', locale: 'ca' })
    .expect(201);
  return response.body as CommunityBody;
}

async function assignTechnician(
  adminAgent: Agent,
  communityId: string,
  userId: string,
): Promise<void> {
  await adminAgent
    .post(`/communities/${communityId}/technicians`)
    .send({ userId })
    .expect(201);
}

interface ElementBody {
  id: string;
  code: string;
}

async function createElement(
  adminAgent: Agent,
  communityId: string,
  label: string,
  elementType: ElementType = 'EXTINGUISHER',
): Promise<ElementBody> {
  const response = await adminAgent
    .post(`/communities/${communityId}/inspectable-elements`)
    .send({
      elementType,
      name: label,
      location: 'Ground floor',
      installedAt: '2026-01-15',
    })
    .expect(201);
  return response.body as ElementBody;
}

// Records the element as not reviewed, so the session can be completed.
async function explainElement(
  agent: Agent,
  sessionId: string,
  elementId: string,
): Promise<void> {
  await agent
    .put(`/review-sessions/${sessionId}/entries/${elementId}`)
    .send({ observations: 'Locked room' })
    .expect(200);
}

interface QuestionBody {
  id: string;
  text: string;
}

async function createQuestion(
  adminAgent: Agent,
  text: string,
  frequency: 'QUARTERLY' | 'ANNUAL' = 'QUARTERLY',
): Promise<QuestionBody> {
  const response = await adminAgent
    .post('/checklist-questions')
    .send({
      elementType: 'EXTINGUISHER',
      frequencies: [frequency],
      text,
    })
    .expect(201);
  return response.body as QuestionBody;
}

interface TemplateBody {
  id: string;
}

async function createActiveTemplate(
  adminAgent: Agent,
  name: string,
  questionIds: string[],
  frequency: 'QUARTERLY' | 'ANNUAL' = 'QUARTERLY',
): Promise<TemplateBody> {
  const draft = (
    await adminAgent
      .post('/review-templates')
      .send({ elementType: 'EXTINGUISHER', frequency, name })
      .expect(201)
  ).body as TemplateBody;
  await adminAgent
    .put(`/review-templates/${draft.id}/questions`)
    .send({ questionIds })
    .expect(200);
  await adminAgent.post(`/review-templates/${draft.id}/activate`).expect(201);
  return draft;
}

interface SessionBody {
  id: string;
  communityId: string;
  templateId: string;
  performedById: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
}

async function openSession(
  agent: Agent,
  communityId: string,
  templateId: string,
): Promise<SessionBody> {
  const response = await agent
    .post('/review-sessions')
    .send({ communityId, templateId })
    .expect(201);
  return response.body as SessionBody;
}

interface ErrorBody {
  code?: string;
  message?: string;
  statusCode?: number;
}

describe('Review Sessions (e2e)', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'e2e-test-jwt-secret-0123456789abcdef';
    process.env.THROTTLE_KEY_SECRET = 'test-throttle-key-secret-0123456789ab';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    process.env.JWT_EXPIRES_IN = '2h';
  });

  // tasks.md 6.3, spec: all "Performing a review" scenarios — one continuous
  // walk exercising every write in sequence.
  describe('Full lifecycle (tasks.md 6.3)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-lifecycle-admin@example.com';
    const technicianEmail = 'rs-lifecycle-technician@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-lifecycle-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-lifecycle-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('opens, resolves a code, records answers, marks an element unreviewed, resumes and completes', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Lifecycle community',
      );
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-lifecycle-technician-id',
      );
      const elementA = await createElement(
        adminAgent,
        community.id,
        'Extinguisher A',
      );
      const elementB = await createElement(
        adminAgent,
        community.id,
        'Extinguisher B',
      );
      const question = await createQuestion(adminAgent, 'Is the seal intact?');
      const template = await createActiveTemplate(
        adminAgent,
        'Lifecycle template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);

      // OPEN — refused when the user was deactivated meanwhile (TD-63)
      jest
        .spyOn(built.sessionRepository, 'create')
        .mockRejectedValueOnce(new UserNotActiveError());
      await technicianAgent
        .post('/review-sessions')
        .send({ communityId: community.id, templateId: template.id })
        .expect(401);

      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      // EN-270: the names are only on the reads, never on this response.
      const { id, startedAt } = session;
      expect(session).toEqual({
        id,
        communityId: community.id,
        templateId: template.id,
        performedById: 'rs-lifecycle-technician-id',
        status: 'draft',
        startedAt,
        completedAt: null,
      });

      // LIST — the draft is named
      const own = await technicianAgent.get('/review-sessions').expect(200);
      expect(own.body).toEqual([
        {
          ...session,
          communityName: 'Lifecycle community',
          templateName: 'Lifecycle template',
          frequency: 'QUARTERLY',
        },
      ]);

      // RESOLVE + RECORD (element A, answered)
      const resolvedA = await technicianAgent
        .get(`/review-sessions/${session.id}/elements/${elementA.code}`)
        .expect(200);
      expect((resolvedA.body as { element: { id: string } }).element.id).toBe(
        elementA.id,
      );

      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${elementA.id}`)
        .send({ answers: [{ questionId: question.id, value: 'YES' }] })
        .expect(200);

      // MARK UNREVIEWED WITH REASON (element B)
      await technicianAgent
        .get(`/review-sessions/${session.id}/elements/${elementB.code}`)
        .expect(200);
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${elementB.id}`)
        .send({ observations: 'sealed room, no access' })
        .expect(200);

      // RESUME — read back, both entries intact
      const resumed = await technicianAgent
        .get(`/review-sessions/${session.id}`)
        .expect(200);
      const resumedBody = resumed.body as {
        entries: Array<{ inspectableElementId: string; reviewed: boolean }>;
      };
      expect(resumedBody.entries).toHaveLength(2);
      expect(resumed.body).toMatchObject({
        communityName: 'Lifecycle community',
        templateName: 'Lifecycle template',
        frequency: 'QUARTERLY',
      });
      expect(
        resumedBody.entries.find((e) => e.inspectableElementId === elementA.id),
      ).toMatchObject({
        elementCode: elementA.code,
        elementName: 'Extinguisher A',
      });
      expect(
        resumedBody.entries.find((e) => e.inspectableElementId === elementA.id)
          ?.reviewed,
      ).toBe(true);
      expect(
        resumedBody.entries.find((e) => e.inspectableElementId === elementB.id)
          ?.reviewed,
      ).toBe(false);

      // COMPLETE
      const completed = await technicianAgent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(200);
      expect((completed.body as { status: string }).status).toBe('completed');
    });
  });

  // Tech-debt cleanup follow-up: every `:sessionId` route on this
  // controller let a malformed id fall through to the use case (and, on
  // the real Prisma adapter, to an unmapped 500 against `@db.Uuid`) — no
  // route validated the param at all. `:code` (resolveElement) is
  // deliberately left untouched here: an element code is a 10-character
  // string, not a UUID, and is out of scope for this pipe. `:elementId`
  // (recordEntry) IS a UUID and is now covered below too
  // (uuid-path-validation branch).
  describe('Malformed :sessionId/:elementId rejection (tech-debt cleanup)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-invalid-id-admin@example.com';
    const technicianEmail = 'rs-invalid-id-technician@example.com';
    let session: SessionBody;
    let elementId: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-invalid-id-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-invalid-id-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });

      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Invalid-id community',
      );
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-invalid-id-technician-id',
      );
      const element = await createElement(
        adminAgent,
        community.id,
        'Invalid-id extinguisher',
      );
      elementId = element.id;
      const question = await createQuestion(adminAgent, 'Is the seal intact?');
      const template = await createActiveTemplate(
        adminAgent,
        'Invalid-id template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      session = await openSession(technicianAgent, community.id, template.id);
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('rejects a malformed sessionId on GET /review-sessions/:sessionId with 400, not a 500', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .get('/review-sessions/not-a-uuid')
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_SESSION_ID',
      });
    });

    it('rejects a malformed sessionId on DELETE /review-sessions/:sessionId with 400, not a 500', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .delete('/review-sessions/not-a-uuid')
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_SESSION_ID',
      });
    });

    it('rejects a malformed sessionId on GET /review-sessions/:sessionId/elements/:code with 400, not a 500', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .get('/review-sessions/not-a-uuid/elements/SOMECODE1')
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_SESSION_ID',
      });
    });

    it('rejects a malformed sessionId on PUT /review-sessions/:sessionId/entries/:elementId with 400, not a 500', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .put(`/review-sessions/not-a-uuid/entries/${elementId}`)
        .send({ observations: 'irrelevant, should never be read' })
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_SESSION_ID',
      });
    });

    // uuid-path-validation branch: :elementId on this same route was left
    // unvalidated by the tech-debt cleanup above (it is an InspectableElement
    // id, not a session id) — a malformed value reached RecordEntryUseCase
    // and, against this hermetic suite's in-memory fakes, resolved to the
    // generic ELEMENT_NOT_FOUND 404 rather than the real Prisma adapter's
    // unmapped 500 against `@db.Uuid`.
    it('rejects a malformed elementId on PUT /review-sessions/:sessionId/entries/:elementId with 400, not a 404', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .put(`/review-sessions/${session.id}/entries/not-a-uuid`)
        .send({ observations: 'irrelevant, should never be read' })
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_ELEMENT_ID',
      });
    });

    it('rejects a malformed sessionId on POST /review-sessions/:sessionId/complete with 400, not a 500', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const response = await technicianAgent
        .post('/review-sessions/not-a-uuid/complete')
        .expect(400);

      expect(response.body as ErrorBody).toMatchObject({
        statusCode: 400,
        code: 'INVALID_SESSION_ID',
      });
    });

    // A real, well-formed session id is UUID v7 — pins that the pipe added
    // above keeps accepting it (mirrors the same pin added to
    // review-history.e2e-spec.ts).
    it('still accepts a well-formed UUID v7 sessionId', async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      await technicianAgent.get(`/review-sessions/${session.id}`).expect(200);
    });

    // Guard-before-pipe ordering (tech-debt cleanup follow-up): guards run
    // before parameter pipes in Nest's request lifecycle, so an
    // unauthenticated caller must be rejected at 401 before the malformed
    // id is ever inspected — never a 400.
    it('rejects an unauthenticated caller with a malformed sessionId as 401, not 400', async () => {
      await request(built.app.getHttpServer())
        .get('/review-sessions/not-a-uuid')
        .expect(401);
    });

    // The `reviewSession:read` half of this guard-ordering check (an
    // authenticated caller lacking the route's permission must get 403,
    // not 400) is skipped deliberately: role-permission.checker.ts's
    // ROLE_PERMISSIONS table grants `reviewSession:read` to EVERY Role
    // (SYSTEM_ADMIN, MANAGER, MAINTENANCE_COMPANY_MANAGER,
    // MAINTENANCE_TECHNICIAN, COMMUNITY_REPRESENTATIVE) unconditionally —
    // there is no role that could reach this route and be refused by
    // PermissionsGuard, so a 403 case is unreachable here. If a future
    // role is added without this permission, add the case then.
  });

  // tasks.md 6.4, authorization spec "Refusal is proven on every endpoint,
  // not a sample": a correctly authenticated, correctly-permissioned but
  // UNASSIGNED technician hits all 8 declared routes.
  //
  // GET /review-scope and GET /review-sessions are self-scoped (they read
  // the CALLER's own assignments/drafts, never a named community or
  // session) — for those two, "refusal" surfaces as an empty result set
  // rather than a 403/404, since there is no third-party resource to name
  // and reject. The other 6 routes each name a session, community or
  // element and are asserted with their coded rejection.
  describe('Scope matrix — unassigned caller on every route (tasks.md 6.4)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-scope-admin@example.com';
    const ownerEmail = 'rs-scope-owner@example.com';
    const unassignedEmail = 'rs-scope-unassigned@example.com';
    let communityId: string;
    let templateId: string;
    let ownerSessionId: string;
    let elementId: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-scope-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const owner = await buildSeedUser({
        id: 'rs-scope-owner-id',
        email: ownerEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const unassigned = await buildSeedUser({
        id: 'rs-scope-unassigned-id',
        email: unassignedEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, owner, unassigned] });

      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Scope-matrix community',
      );
      communityId = community.id;
      await assignTechnician(adminAgent, communityId, 'rs-scope-owner-id');
      const element = await createElement(
        adminAgent,
        communityId,
        'Extinguisher',
      );
      elementId = element.id;
      const question = await createQuestion(adminAgent, 'Is it charged?');
      const template = await createActiveTemplate(
        adminAgent,
        'Scope-matrix template',
        [question.id],
      );
      templateId = template.id;

      const ownerAgent = await loginAgent(built.app, ownerEmail);
      const session = await openSession(ownerAgent, communityId, templateId);
      ownerSessionId = session.id;
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('GET /review-scope returns an empty scope, not a 403 (self-scoped)', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent.get('/review-scope').expect(200);
      expect((response.body as { communities: unknown[] }).communities).toEqual(
        [],
      );
    });

    it('POST /review-sessions is refused with 403 COMMUNITY_NOT_IN_SCOPE', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .post('/review-sessions')
        .send({ communityId, templateId })
        .expect(403);
      expect(response.body).toMatchObject({ code: 'COMMUNITY_NOT_IN_SCOPE' });
    });

    it('GET /review-sessions returns an empty list, not a 403 (self-scoped)', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent.get('/review-sessions').expect(200);
      expect(response.body).toEqual([]);
    });

    it("GET /review-sessions/:sessionId on someone else's session is refused with 404 REVIEW_SESSION_NOT_FOUND", async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .get(`/review-sessions/${ownerSessionId}`)
        .expect(404);
      expect(response.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_FOUND' });
    });

    it('GET .../elements/:code is refused with 404 REVIEW_SESSION_NOT_FOUND', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .get(`/review-sessions/${ownerSessionId}/elements/ANYCODE00`)
        .expect(404);
      expect(response.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_FOUND' });
    });

    it('PUT .../entries/:elementId is refused with 404 REVIEW_SESSION_NOT_FOUND', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .put(`/review-sessions/${ownerSessionId}/entries/${elementId}`)
        .send({ observations: 'irrelevant' })
        .expect(404);
      expect(response.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_FOUND' });
    });

    it('POST .../complete is refused with 404 REVIEW_SESSION_NOT_FOUND', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .post(`/review-sessions/${ownerSessionId}/complete`)
        .expect(404);
      expect(response.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_FOUND' });
    });

    it('DELETE /review-sessions/:sessionId is refused with 404 REVIEW_SESSION_NOT_FOUND', async () => {
      const agent = await loginAgent(built.app, unassignedEmail);
      const response = await agent
        .delete(`/review-sessions/${ownerSessionId}`)
        .expect(404);
      expect(response.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_FOUND' });
    });
  });

  // tasks.md 6.5, spec "Rejected Codes Are Indistinguishable".
  describe('Code indistinguishability (tasks.md 6.5)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-indist-admin@example.com';
    const technicianEmail = 'rs-indist-technician@example.com';
    let sessionId: string;
    let foreignCode: string;
    let decommissionedCode: string;
    let deletedCode: string;
    let otherTypeCode: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-indist-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-indist-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });

      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(adminAgent, 'Indist community');
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-indist-technician-id',
      );
      const foreignCommunity = await createCommunity(
        adminAgent,
        'Foreign community',
      );

      const decommissioned = await createElement(
        adminAgent,
        community.id,
        'Decommissioned extinguisher',
      );
      decommissionedCode = decommissioned.code;
      await adminAgent
        .patch(
          `/communities/${community.id}/inspectable-elements/${decommissioned.id}`,
        )
        .send({ deactivated: true })
        .expect(200);

      const deleted = await createElement(
        adminAgent,
        community.id,
        'Soon deleted extinguisher',
      );
      deletedCode = deleted.code;
      await adminAgent
        .delete(
          `/communities/${community.id}/inspectable-elements/${deleted.id}`,
        )
        .expect(204);

      const foreignElement = await createElement(
        adminAgent,
        foreignCommunity.id,
        'Foreign extinguisher',
      );
      foreignCode = foreignElement.code;

      const otherType = await createElement(
        adminAgent,
        community.id,
        'Hose reel',
        'BIE',
      );
      otherTypeCode = otherType.code;

      // A session needs one active element of its type.
      await createElement(adminAgent, community.id, 'Active extinguisher');

      const question = await createQuestion(adminAgent, 'Is the gauge green?');
      const template = await createActiveTemplate(
        adminAgent,
        'Indist template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      sessionId = session.id;
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('unknown, foreign-community, other-type, decommissioned and soft-deleted codes all produce byte-identical 404 bodies', async () => {
      const agent = await loginAgent(built.app, technicianEmail);

      const unknown = await agent
        .get(`/review-sessions/${sessionId}/elements/NOTREAL00`)
        .expect(404);
      const foreign = await agent
        .get(`/review-sessions/${sessionId}/elements/${foreignCode}`)
        .expect(404);
      const decommissioned = await agent
        .get(`/review-sessions/${sessionId}/elements/${decommissionedCode}`)
        .expect(404);
      const deleted = await agent
        .get(`/review-sessions/${sessionId}/elements/${deletedCode}`)
        .expect(404);

      const otherType = await agent
        .get(`/review-sessions/${sessionId}/elements/${otherTypeCode}`)
        .expect(404);

      expect(unknown.status).toBe(foreign.status);
      expect(unknown.body).toEqual(otherType.body);
      expect(unknown.body).toEqual(foreign.body);
      expect(unknown.body).toEqual(decommissioned.body);
      expect(unknown.body).toEqual(deleted.body);
      expect(unknown.body).toMatchObject({ code: 'ELEMENT_NOT_FOUND' });
    });
  });

  // tasks.md 6.6, spec "Sessions Render the Template's Frozen Snapshot".
  describe('Frozen snapshot independence from the live pool (tasks.md 6.6)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-snapshot-admin@example.com';
    const technicianEmail = 'rs-snapshot-technician@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-snapshot-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-snapshot-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('editing the live pool after opening does not change the rendered wording; soft-deleting the pool question still renders it', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(adminAgent, 'Snapshot community');
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-snapshot-technician-id',
      );
      const element = await createElement(
        adminAgent,
        community.id,
        'Extinguisher',
      );
      const question = await createQuestion(adminAgent, 'Original wording');
      const template = await createActiveTemplate(
        adminAgent,
        'Snapshot template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );

      const before = await technicianAgent
        .get(`/review-sessions/${session.id}/elements/${element.code}`)
        .expect(200);
      expect(
        (before.body as { questions: Array<{ text: string }> }).questions[0]
          .text,
      ).toBe('Original wording');

      // Edit the LIVE pool question's wording.
      await adminAgent
        .patch(`/checklist-questions/${question.id}`)
        .send({ text: 'Changed wording' })
        .expect(200);

      const afterEdit = await technicianAgent
        .get(`/review-sessions/${session.id}/elements/${element.code}`)
        .expect(200);
      expect(afterEdit.body).toEqual(before.body);

      // Soft-delete the LIVE pool question.
      await adminAgent
        .delete(`/checklist-questions/${question.id}`)
        .expect(204);

      const afterDelete = await technicianAgent
        .get(`/review-sessions/${session.id}/elements/${element.code}`)
        .expect(200);
      expect(
        (afterDelete.body as { questions: Array<{ text: string }> }).questions,
      ).toEqual([
        (before.body as { questions: Array<{ text: string }> }).questions[0],
      ]);
    });
  });

  // tasks.md 6.7 + 6.8, spec "Completed Sessions Are Immutable". Two DISTINCT
  // rejection causes on the SAME 3 calls: SYSTEM_ADMIN never reaches the
  // domain guard (403, no reviewSession:* permission at all); the session's
  // OWN performer legitimately holds the permission and IS in scope, so
  // their identical calls reach the domain guard and are rejected there
  // (409) — the row that actually proves the immutability invariant, not
  // just the permission gate (design.md "corrected 2026-09-06").
  describe('Immutability after completion (tasks.md 6.7, 6.8)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-immutable-admin@example.com';
    const technicianEmail = 'rs-immutable-technician@example.com';
    let sessionId: string;
    let elementId: string;

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-immutable-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-immutable-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });

      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Immutable community',
      );
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-immutable-technician-id',
      );
      const element = await createElement(
        adminAgent,
        community.id,
        'Extinguisher',
      );
      elementId = element.id;
      const question = await createQuestion(adminAgent, 'Is it accessible?');
      const template = await createActiveTemplate(
        adminAgent,
        'Immutable template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      sessionId = session.id;
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${element.id}`)
        .send({ observations: 'sealed, no access' })
        .expect(200);
      await technicianAgent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(200);
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('SYSTEM_ADMIN is refused with 403 on all three mutations (permission gate, never reaches the domain guard)', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);

      const put = await adminAgent
        .put(`/review-sessions/${sessionId}/entries/${elementId}`)
        .send({ observations: 'attempted after completion' })
        .expect(403);
      const complete = await adminAgent
        .post(`/review-sessions/${sessionId}/complete`)
        .expect(403);
      const del = await adminAgent
        .delete(`/review-sessions/${sessionId}`)
        .expect(403);

      // No reviewSession:* permission at all — the bare PermissionsGuard
      // rejection, no coded body (mirrors every other 403 in this codebase
      // before review-session/design.md Decision 4).
      expect(put.status).toBe(403);
      expect(complete.status).toBe(403);
      expect(del.status).toBe(403);
    });

    it("the session's own performer is refused with 409 REVIEW_SESSION_NOT_EDITABLE on all three mutations (the domain guard itself)", async () => {
      const technicianAgent = await loginAgent(built.app, technicianEmail);

      const put = await technicianAgent
        .put(`/review-sessions/${sessionId}/entries/${elementId}`)
        .send({ observations: 'attempted after completion' })
        .expect(409);
      expect(put.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_EDITABLE' });

      const complete = await technicianAgent
        .post(`/review-sessions/${sessionId}/complete`)
        .expect(409);
      expect(complete.body).toMatchObject({
        code: 'REVIEW_SESSION_NOT_EDITABLE',
      });

      const del = await technicianAgent
        .delete(`/review-sessions/${sessionId}`)
        .expect(409);
      expect(del.body).toMatchObject({ code: 'REVIEW_SESSION_NOT_EDITABLE' });
    });
  });

  // tasks.md 6.9, design.md Interfaces/Contracts `discardDraft`.
  describe('Discard cascade (tasks.md 6.9)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-discard-admin@example.com';
    const technicianEmail = 'rs-discard-technician@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-discard-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-discard-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('discarding a draft with recorded entries removes it entirely — no residual open-draft row blocks a fresh open for the same pair', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(adminAgent, 'Discard community');
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-discard-technician-id',
      );
      const element = await createElement(
        adminAgent,
        community.id,
        'Extinguisher',
      );
      const question = await createQuestion(adminAgent, 'Is it charged?');
      const template = await createActiveTemplate(
        adminAgent,
        'Discard template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${element.id}`)
        .send({ observations: 'sealed, no access' })
        .expect(200);

      await technicianAgent
        .delete(`/review-sessions/${session.id}`)
        .expect(204);

      await technicianAgent.get(`/review-sessions/${session.id}`).expect(404);

      // If the discard had left a residual `draft` row (or its recorded
      // entry) behind, the hand-written partial unique index
      // (ReviewSession_open_draft_key) would collide here.
      const reopened = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      expect(reopened.status).toBe('draft');
    });

    it('discarding a completed session returns 409 and deletes nothing', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Discard-completed community',
      );
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-discard-technician-id',
      );
      const element = await createElement(
        adminAgent,
        community.id,
        'Extinguisher',
      );
      const question = await createQuestion(adminAgent, 'Is it charged?');
      const template = await createActiveTemplate(
        adminAgent,
        'Discard-completed template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${element.id}`)
        .send({ observations: 'sealed, no access' })
        .expect(200);
      await technicianAgent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(200);

      const rejected = await technicianAgent
        .delete(`/review-sessions/${session.id}`)
        .expect(409);
      expect(rejected.body).toMatchObject({
        code: 'REVIEW_SESSION_NOT_EDITABLE',
      });

      const stillThere = await technicianAgent
        .get(`/review-sessions/${session.id}`)
        .expect(200);
      expect((stillThere.body as { status: string }).status).toBe('completed');
    });
  });

  // tasks.md 6.10, spec "Adjacent Review Capabilities Are Not Introduced" +
  // review-template-management spec "No Review Session Surface" (the
  // reverse direction). Mirrors review-template.e2e-spec.ts's own
  // forbidden-identifier scan.
  describe('Scope guards (tasks.md 6.10)', () => {
    const scanRoot = path.join(
      __dirname,
      '..',
      'src',
      'modules',
      'review-session',
    );
    const webScanRoot = path.join(__dirname, '..', '..', 'web', 'src');

    // TD-16: the review schedule web surface is recognized by naming
    // convention, not by an exact file list, so new or moved schedule files
    // need no edit here. A path (relative to apps/web/src) belongs to it when
    // a directory or file name is exactly `review-schedule` / `ReviewSchedule`
    // or continues with a non-lowercase character (`ReviewSchedulePage.tsx`,
    // `review-schedule.ts`), so `ReviewScheduler` or `review-scheduled` do
    // not qualify.
    const isReviewScheduleFile = (relative: string): boolean =>
      relative
        .split('/')
        .some((segment) =>
          /^(review-schedule|ReviewSchedule)(?![a-z])/.test(segment),
        );
    // The home page alerts (EN-237) count the schedule's overdue, never-
    // reviewed and upcoming rows, so they legitimately say "overdue". They are
    // recognized the same way (a directory or file name that is `HomeAlerts`
    // or continues with a non-lowercase character) but, unlike the schedule,
    // they are still scanned for every other forbidden term (EN-239).
    const isHomeAlertsFile = (relative: string): boolean =>
      relative
        .split('/')
        .some((segment) => /^HomeAlerts(?![a-z])/.test(segment));
    const overdueTerms = new Set(['overdue', 'Overdue']);
    const excludedDirs = new Set(['node_modules', 'dist', '.turbo']);

    function collectFiles(target: string): string[] {
      if (!fs.existsSync(target)) {
        return [];
      }
      const stat = fs.statSync(target);
      if (stat.isFile()) {
        return [target];
      }
      const entries = fs.readdirSync(target, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        if (excludedDirs.has(entry.name)) {
          continue;
        }
        const fullPath = path.join(target, entry.name);
        if (entry.isDirectory()) {
          files.push(...collectFiles(fullPath));
        } else {
          files.push(fullPath);
        }
      }
      return files;
    }

    // Concrete implementation-level symbols and library names, not prose —
    // this codebase's own comments freely discuss "history", "scheduling"
    // and "export" as things deliberately NOT built (see design.md/spec.md
    // in this very change), so a bare English-word scan would flag its own
    // documentation. These identifiers would only appear if the capability
    // itself had actually been introduced.
    it('no review-session file introduces a scheduling, reminder or export/signing mechanism', () => {
      const forbidden = [
        'dueDate',
        'overdue',
        'Overdue',
        'node-cron',
        'CronJob',
        'nodemailer',
        'PDFDocument',
        'pdfkit',
        'puppeteer',
        'ExportReviewSession',
        'GenerateReviewSessionPdf',
        'ReviewSessionHistoryController',
        'ReviewSessionHistoryUseCase',
        'ScheduleReviewSession',
      ];
      const offenders: string[] = [];
      for (const file of collectFiles(scanRoot)) {
        const content = fs.readFileSync(file, 'utf-8');
        for (const term of forbidden) {
          if (content.includes(term)) {
            offenders.push(`${term} found in ${file}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('no review-session route path is a history/export/scheduling surface', () => {
      const controllerPath = path.join(
        scanRoot,
        'presentation',
        'review-session.controller.ts',
      );
      const content = fs.readFileSync(controllerPath, 'utf-8');
      const routeDecorator = /@(?:Get|Post|Put|Delete|Patch)\(([^)]*)\)/g;
      const forbiddenSegment =
        /history|export|schedule|reminder|sign(?!ed-in)/i;
      const offendingRoutes: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = routeDecorator.exec(content)) !== null) {
        if (forbiddenSegment.test(match[1])) {
          offendingRoutes.push(match[0]);
        }
      }
      expect(offendingRoutes).toEqual([]);
    });

    it.each([
      ['pages/ReviewSchedulePage.tsx', true],
      ['pages/ReviewSchedulePage.test.tsx', true],
      ['review-schedule/schedule-labels.ts', true],
      ['review-schedule/schedule-labels.test.ts', true],
      ['api/review-schedule.ts', true],
      ['components/schedule/ReviewScheduleRow.tsx', true],
      ['pages/ReviewSessionPage.tsx', false],
      ['pages/ReviewScheduler.tsx', false],
      ['api/review-scheduled-sessions.ts', false],
      ['i18n/locales/en.json', false],
      ['home/HomeAlerts.tsx', false],
    ])('isReviewScheduleFile(%s) is %s', (relative, expected) => {
      expect(isReviewScheduleFile(relative)).toBe(expected);
    });

    it.each([
      ['home/HomeAlerts.tsx', true],
      ['home/HomeAlerts.test.tsx', true],
      ['HomeAlerts/AlertRow.tsx', true],
      ['home/HomeAlertsy.tsx', false],
      ['pages/HomePage.tsx', false],
      ['pages/ReviewSchedulePage.tsx', false],
    ])('isHomeAlertsFile(%s) is %s', (relative, expected) => {
      expect(isHomeAlertsFile(relative)).toBe(expected);
    });

    // Concrete web identifiers that would only appear if a scheduling,
    // reminder, export or history mechanism had been built.
    const webForbidden = [
      'dueDate',
      'overdue',
      'Overdue',
      'PDFDocument',
      'pdfkit',
      'jspdf',
      'ExportReviewSession',
      'ReviewSessionHistory',
      'ScheduleReviewSession',
    ];

    // The review schedule (FR-009 slice 1) legitimately speaks of overdue
    // reviews. It is its own surface, not a review-session mechanism, so its
    // files are skipped by naming convention (isReviewScheduleFile, TD-16).
    // The home page alerts are scanned without `overdue`/`Overdue`
    // (isHomeAlertsFile, EN-239). The locale catalogs are scanned without
    // their `reviewSchedule` subtree and the home page alerts' `home.alerts`
    // subtree (EN-237), and the locale key-set test without its
    // `reviewSchedule.*` key paths. Every other key and file is scanned.
    const webOffendingTerms = (relative: string, content: string): string[] => {
      if (isReviewScheduleFile(relative)) {
        return [];
      }
      let scanned = content;
      if (relative.startsWith('i18n/locales/') && relative.endsWith('.json')) {
        const catalog = JSON.parse(content) as Record<string, unknown>;
        delete catalog.reviewSchedule;
        const home = catalog.home as Record<string, unknown> | undefined;
        if (home) delete home.alerts;
        scanned = JSON.stringify(catalog);
      } else if (relative === 'i18n/locales.test.ts') {
        scanned = content.replace(/reviewSchedule\.[\w.]+/g, '');
      }
      const terms = isHomeAlertsFile(relative)
        ? webForbidden.filter((term) => !overdueTerms.has(term))
        : webForbidden;
      return terms.filter((term) => scanned.includes(term));
    };

    it.each([
      ['home/HomeAlerts.tsx', 'const overdue = 1; Overdue', []],
      ['home/HomeAlerts.tsx', 'overdue; const dueDate = 1', ['dueDate']],
      ['home/HomeAlerts.test.tsx', 'overdue; new jspdf()', ['jspdf']],
      ['pages/ReviewSchedulePage.tsx', 'overdue; dueDate', []],
      ['pages/HomePage.tsx', 'overdue', ['overdue']],
      [
        'i18n/locales/en.json',
        '{"home":{"alerts":{"a":"Overdue"}},"reviewSchedule":{"b":"overdue"},"x":"dueDate"}',
        ['dueDate'],
      ],
      [
        'i18n/locales.test.ts',
        "'reviewSchedule.overdue'; 'Overdue'",
        ['Overdue'],
      ],
    ])(
      'webOffendingTerms(%s, %j) is %j',
      (relative, content, expected: string[]) => {
        expect(webOffendingTerms(relative, content)).toEqual(expected);
      },
    );

    // Corrected review-session/08 (PR8/8, discovered during the PR8 full-
    // suite run, not something PR8 introduced): this assertion originally
    // proved the web flow did NOT exist yet, per its own title ("FR-007 web
    // flow ships in PR 7") — written in PR 6, before PR 7 shipped it. Once
    // PR 7 shipped `apps/web/src/pages/ReviewSession*.tsx` etc., the
    // assertion became permanently false by design, not a regression. There
    // is no longer a "not built yet" fact left to prove; the real ongoing
    // guarantee — no scheduling/reminder/export/history mechanism, on the
    // web side either — is the one worth keeping, mirroring the sibling
    // scanRoot check above for the API module.
    it('no review-session web file introduces a scheduling, reminder, export or history mechanism', () => {
      const offenders: string[] = [];
      for (const file of collectFiles(webScanRoot)) {
        const relative = path
          .relative(webScanRoot, file)
          .split(path.sep)
          .join('/');
        const content = fs.readFileSync(file, 'utf-8');
        for (const term of webOffendingTerms(relative, content)) {
          offenders.push(`${term} found in ${file}`);
        }
      }
      expect(offenders).toEqual([]);
    });

    it('the ReviewSessionStatus Postgres enum declares no signed value', () => {
      const schemaPath = path.join(__dirname, '..', 'prisma', 'schema.prisma');
      const content = fs.readFileSync(schemaPath, 'utf-8');
      const match = /enum ReviewSessionStatus \{([^}]*)\}/.exec(content);
      expect(match).not.toBeNull();
      expect(match?.[1]).not.toMatch(/signed/i);
    });
  });

  // tasks.md 6.11, spec "Complete a Session With Explained Gaps Only" —
  // "Decommissioned and soft-deleted elements do not block completion".
  describe('Partial completion with decommissioned/soft-deleted elements (tasks.md 6.11)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-partial-admin@example.com';
    const technicianEmail = 'rs-partial-technician@example.com';

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: 'rs-partial-admin-id',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: 'rs-partial-technician-id',
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      built = await buildApp({ users: [admin, technician] });
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('completes with one reviewed element plus a decommissioned and a soft-deleted one requiring no entry', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(adminAgent, 'Partial community');
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-partial-technician-id',
      );
      const reviewed = await createElement(
        adminAgent,
        community.id,
        'Reviewed',
      );
      const decommissioned = await createElement(
        adminAgent,
        community.id,
        'Decommissioned',
      );
      await adminAgent
        .patch(
          `/communities/${community.id}/inspectable-elements/${decommissioned.id}`,
        )
        .send({ deactivated: true })
        .expect(200);
      const deleted = await createElement(adminAgent, community.id, 'Deleted');
      await adminAgent
        .delete(
          `/communities/${community.id}/inspectable-elements/${deleted.id}`,
        )
        .expect(204);
      const question = await createQuestion(adminAgent, 'Is it charged?');
      const template = await createActiveTemplate(
        adminAgent,
        'Partial template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${reviewed.id}`)
        .send({ answers: [{ questionId: question.id, value: 'YES' }] })
        .expect(200);

      const completed = await technicianAgent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(200);
      expect((completed.body as { status: string }).status).toBe('completed');
    });

    it('rejects completion when an active element has neither an answer nor a reason, listing its code', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(
        adminAgent,
        'Partial-gap community',
      );
      await assignTechnician(
        adminAgent,
        community.id,
        'rs-partial-technician-id',
      );
      const reviewed = await createElement(
        adminAgent,
        community.id,
        'Reviewed',
      );
      const gap = await createElement(adminAgent, community.id, 'Uncovered');
      const question = await createQuestion(adminAgent, 'Is it charged?');
      const template = await createActiveTemplate(
        adminAgent,
        'Partial-gap template',
        [question.id],
      );

      const technicianAgent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(
        technicianAgent,
        community.id,
        template.id,
      );
      await technicianAgent
        .put(`/review-sessions/${session.id}/entries/${reviewed.id}`)
        .send({ answers: [{ questionId: question.id, value: 'YES' }] })
        .expect(200);

      const rejected = await technicianAgent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(409);
      expect(rejected.body).toMatchObject({
        code: 'UNREVIEWED_ELEMENTS_WITHOUT_REASON',
        elementCodes: [gap.code],
      });

      const stillDraft = await technicianAgent
        .get(`/review-sessions/${session.id}`)
        .expect(200);
      expect((stillDraft.body as { status: string }).status).toBe('draft');
    });
  });

  // reviewer-signature T2: completion is the signing act, and signing
  // requires the performer's own registered signature, snapshotted onto the
  // session (review-session-management "Completion Is the Signing Act").
  describe('Signing requires a signature (reviewer-signature T2)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-sign-admin@example.com';
    const technicianEmail = 'rs-sign-technician@example.com';
    const representativeEmail = 'rs-sign-representative@example.com';
    const technicianId = '00000000-0000-7000-8000-0000000005a1';
    const representativeId = '00000000-0000-7000-8000-0000000005a2';
    const PNG = pngHeader(40, 12);

    beforeAll(async () => {
      const admin = await buildSeedUser({
        id: '00000000-0000-7000-8000-0000000005a0',
        email: adminEmail,
        role: 'SYSTEM_ADMIN',
      });
      const technician = await buildSeedUser({
        id: technicianId,
        email: technicianEmail,
        role: 'MAINTENANCE_TECHNICIAN',
      });
      const representative = await buildSeedUser({
        id: representativeId,
        email: representativeEmail,
        role: 'COMMUNITY_REPRESENTATIVE',
      });
      built = await buildApp({ users: [admin, technician, representative] });
    });

    afterAll(async () => {
      await built.app.close();
    });

    // Each case starts with both performers holding the seeded signature, so
    // a case that removes or replaces one never leaks into the next.
    beforeEach(async () => {
      await seedSignatures(built.fileStorage, built.signatures, [
        technicianId,
        representativeId,
      ]);
    });

    // A community whose only element is already explained, so the session
    // can be completed.
    async function openOwnSession(
      who: 'technician' | 'representative',
      label: string,
    ) {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const community = await createCommunity(adminAgent, label);
      const element = await createElement(adminAgent, community.id, label);
      if (who === 'technician') {
        await assignTechnician(adminAgent, community.id, technicianId);
      } else {
        await adminAgent
          .post(`/communities/${community.id}/representatives`)
          .send({ userId: representativeId })
          .expect(201);
      }
      const question = await createQuestion(adminAgent, `${label} question`);
      const template = await createActiveTemplate(
        adminAgent,
        `${label} template`,
        [question.id],
      );
      const agent = await loginAgent(
        built.app,
        who === 'technician' ? technicianEmail : representativeEmail,
      );
      const session = await openSession(agent, community.id, template.id);
      await explainElement(agent, session.id, element.id);
      return { agent, session };
    }

    function signatureKeys(): string[] {
      return built.fileStorage
        .keys()
        .filter((key) => key.startsWith('review-signatures/'));
    }

    // The copy's key is fresh per signing attempt:
    // review-signatures/<sessionId>-<id>.<ext>.
    function recordedKey(sessionId: string): string {
      const key = built.sessionRepository.signatureStorageKeyOf(sessionId);
      expect(key).toMatch(
        new RegExp(`^review-signatures/${sessionId}-[0-9a-f-]+\\.png$`),
      );
      return key as string;
    }

    async function removeSignature(userId: string): Promise<void> {
      await built.fileStorage.delete(`signatures/${userId}.png`);
    }

    it('answers 409 SIGNATURE_REQUIRED to a performer without a signature, keeping the session a draft and storing nothing', async () => {
      const { agent, session } = await openOwnSession(
        'technician',
        'No-signature community',
      );
      await removeSignature(technicianId);

      const response = await agent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(409);

      expect((response.body as ErrorBody).code).toBe('SIGNATURE_REQUIRED');
      const stored = await agent
        .get(`/review-sessions/${session.id}`)
        .expect(200);
      expect((stored.body as { status: string }).status).toBe('draft');
      expect(signatureKeys()).toEqual([]);
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        null,
      );

      // Registering a signature unblocks the same session.
      await seedSignatures(built.fileStorage, built.signatures, [technicianId]);
      await agent.post(`/review-sessions/${session.id}/complete`).expect(200);
    });

    it('a technician signs: the copy has the same bytes under a fresh review-signatures/<id>-<id>.png key that is recorded', async () => {
      const { agent, session } = await openOwnSession(
        'technician',
        'Technician signs community',
      );

      const completed = await agent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(200);

      expect((completed.body as { status: string }).status).toBe('completed');
      const key = recordedKey(session.id);
      expect(signatureKeys()).toContain(key);
      expect(await built.fileStorage.get(key)).toEqual(PNG);
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        key,
      );
    });

    it('a representative signs the same way', async () => {
      const { agent, session } = await openOwnSession(
        'representative',
        'Representative signs community',
      );

      await agent.post(`/review-sessions/${session.id}/complete`).expect(200);

      const key = recordedKey(session.id);
      expect(await built.fileStorage.get(key)).toEqual(PNG);
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        key,
      );
    });

    it('a representative without a signature gets 409 SIGNATURE_REQUIRED too', async () => {
      const { agent, session } = await openOwnSession(
        'representative',
        'Representative no-signature community',
      );
      await removeSignature(representativeId);

      const response = await agent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(409);

      expect((response.body as ErrorBody).code).toBe('SIGNATURE_REQUIRED');
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        null,
      );
    });

    it("replacing the performer's signature afterwards leaves the signed session's copy unchanged", async () => {
      const { agent, session } = await openOwnSession(
        'technician',
        'Replace-after community',
      );
      await agent.post(`/review-sessions/${session.id}/complete`).expect(200);
      const key = recordedKey(session.id);

      await agent
        .put('/me/signature')
        .attach('file', pngHeader(99, 99), 'new.png')
        .expect(200);

      expect(await built.fileStorage.get(key)).toEqual(PNG);
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        key,
      );
    });
  });

  // review-session-management "Own Session Reads Name Their Context"
  // (EN-270): through the real CommunityScopeChecker, with the caller's role.
  describe('Community name in the own session list (EN-270)', () => {
    let built: BuiltApp;
    let communityId: string;
    let templateId: string;
    const adminEmail = 'rs-names-admin@example.com';
    const technicianId = '00000000-0000-7000-8000-0000000007a1';
    const representativeId = '00000000-0000-7000-8000-0000000007a2';

    beforeAll(async () => {
      built = await buildApp({
        users: [
          await buildSeedUser({
            id: 'rs-names-admin-id',
            email: adminEmail,
            role: 'SYSTEM_ADMIN',
          }),
          await buildSeedUser({
            id: technicianId,
            email: 'rs-names-technicians@example.com',
            role: 'MAINTENANCE_TECHNICIAN',
          }),
          await buildSeedUser({
            id: representativeId,
            email: 'rs-names-representatives@example.com',
            role: 'COMMUNITY_REPRESENTATIVE',
          }),
        ],
      });
      const adminAgent = await loginAgent(built.app, adminEmail);
      communityId = (await createCommunity(adminAgent, 'Named community')).id;
      await createElement(adminAgent, communityId, 'Named element');
      const question = await createQuestion(adminAgent, 'Is it charged?');
      templateId = (
        await createActiveTemplate(adminAgent, 'Named template', [question.id])
      ).id;
    });

    afterAll(async () => {
      await built.app.close();
    });

    it.each([
      ['technicians', technicianId],
      ['representatives', representativeId],
    ])(
      'names the community while the assignment (%s) is active, and keeps the draft without the name afterwards',
      async (kind, userId) => {
        const adminAgent = await loginAgent(built.app, adminEmail);
        await adminAgent
          .post(`/communities/${communityId}/${kind}`)
          .send({ userId })
          .expect(201);
        const agent = await loginAgent(
          built.app,
          `rs-names-${kind}@example.com`,
        );
        const session = await openSession(agent, communityId, templateId);

        const assigned = await agent.get('/review-sessions').expect(200);
        expect(assigned.body).toMatchObject([
          { id: session.id, communityName: 'Named community' },
        ]);

        await adminAgent
          .delete(`/communities/${communityId}/${kind}/${userId}`)
          .expect(204);

        const unassigned = await agent.get('/review-sessions').expect(200);
        expect(unassigned.body).toMatchObject([
          {
            id: session.id,
            communityName: null,
            templateName: 'Named template',
          },
        ]);
      },
    );
  });

  // review-session-management "Annual Reviews Are Reserved for Maintenance
  // Technicians" (TD-57).
  describe('Annual reviews are reserved for technicians (TD-57)', () => {
    let built: BuiltApp;
    let elementId: string;
    let communityId: string;
    let annualId: string;
    let quarterlyId: string;
    const adminEmail = 'rs-annual-admin@example.com';
    const technicianEmail = 'rs-annual-technician@example.com';
    const representativeEmail = 'rs-annual-representative@example.com';
    const technicianId = '00000000-0000-7000-8000-0000000006a1';
    const representativeId = '00000000-0000-7000-8000-0000000006a2';

    beforeAll(async () => {
      built = await buildApp({
        users: [
          await buildSeedUser({
            id: '00000000-0000-7000-8000-0000000006a0',
            email: adminEmail,
            role: 'SYSTEM_ADMIN',
          }),
          await buildSeedUser({
            id: technicianId,
            email: technicianEmail,
            role: 'MAINTENANCE_TECHNICIAN',
          }),
          await buildSeedUser({
            id: representativeId,
            email: representativeEmail,
            role: 'COMMUNITY_REPRESENTATIVE',
          }),
        ],
      });
      await seedSignatures(built.fileStorage, built.signatures, [
        technicianId,
        representativeId,
      ]);

      const adminAgent = await loginAgent(built.app, adminEmail);
      communityId = (await createCommunity(adminAgent, 'Annual community')).id;
      elementId = (
        await createElement(adminAgent, communityId, 'Annual element')
      ).id;
      await assignTechnician(adminAgent, communityId, technicianId);
      await adminAgent
        .post(`/communities/${communityId}/representatives`)
        .send({ userId: representativeId })
        .expect(201);
      const annualQuestion = await createQuestion(
        adminAgent,
        'Annual question',
        'ANNUAL',
      );
      annualId = (
        await createActiveTemplate(
          adminAgent,
          'Annual template',
          [annualQuestion.id],
          'ANNUAL',
        )
      ).id;
      const quarterlyQuestion = await createQuestion(
        adminAgent,
        'Quarterly question',
      );
      quarterlyId = (
        await createActiveTemplate(adminAgent, 'Quarterly template', [
          quarterlyQuestion.id,
        ])
      ).id;
    });

    afterAll(async () => {
      await built.app.close();
    });

    async function offeredTemplateIds(agent: Agent): Promise<string[]> {
      const response = await agent.get('/review-scope').expect(200);
      return (response.body as { templates: TemplateBody[] }).templates.map(
        (template) => template.id,
      );
    }

    it('offers a representative only the quarterly template and answers 403 ANNUAL_REVIEW_NOT_ALLOWED when they open the annual one', async () => {
      const agent = await loginAgent(built.app, representativeEmail);

      expect(await offeredTemplateIds(agent)).toEqual([quarterlyId]);

      const response = await agent
        .post('/review-sessions')
        .send({ communityId, templateId: annualId })
        .expect(403);
      expect((response.body as ErrorBody).code).toBe(
        'ANNUAL_REVIEW_NOT_ALLOWED',
      );
      const own = await agent.get('/review-sessions').expect(200);
      expect(own.body).toEqual([]);
    });

    it('answers 403 ANNUAL_REVIEW_NOT_ALLOWED when a representative signs an existing annual draft, which can still be discarded', async () => {
      const agent = await loginAgent(built.app, representativeEmail);
      // Seeded directly: no route can create this draft any more.
      const sessionId = '00000000-0000-7000-8000-0000000006b1';
      built.sessionRepository.seed(
        new ReviewSession({
          id: sessionId,
          communityId,
          templateId: annualId,
          performedById: representativeId,
          status: 'draft',
          startedAt: new Date(),
          completedAt: null,
        }),
      );

      const response = await agent
        .post(`/review-sessions/${sessionId}/complete`)
        .expect(403);

      expect((response.body as ErrorBody).code).toBe(
        'ANNUAL_REVIEW_NOT_ALLOWED',
      );
      expect(built.sessionRepository.signatureStorageKeyOf(sessionId)).toBe(
        null,
      );
      const stored = await agent
        .get(`/review-sessions/${sessionId}`)
        .expect(200);
      expect((stored.body as SessionBody).status).toBe('draft');
      await agent.delete(`/review-sessions/${sessionId}`).expect(204);
    });

    it('offers a technician both templates and lets them open and sign the annual one', async () => {
      const agent = await loginAgent(built.app, technicianEmail);

      expect((await offeredTemplateIds(agent)).sort()).toEqual(
        [annualId, quarterlyId].sort(),
      );

      const session = await openSession(agent, communityId, annualId);
      await explainElement(agent, session.id, elementId);
      await agent.post(`/review-sessions/${session.id}/complete`).expect(200);
    });
  });

  // spec "A Review Needs an Active Element of Its Type" (TD-73).
  describe('A review needs an active element of its type (TD-73)', () => {
    let built: BuiltApp;
    const adminEmail = 'rs-empty-admin@example.com';
    const technicianEmail = 'rs-empty-technician@example.com';
    const technicianId = 'rs-empty-technician-id';
    let communityId: string;
    let templateId: string;

    beforeAll(async () => {
      built = await buildApp({
        users: [
          await buildSeedUser({
            id: 'rs-empty-admin-id',
            email: adminEmail,
            role: 'SYSTEM_ADMIN',
          }),
          await buildSeedUser({
            id: technicianId,
            email: technicianEmail,
            role: 'MAINTENANCE_TECHNICIAN',
          }),
        ],
      });
      await seedSignatures(built.fileStorage, built.signatures, [technicianId]);
      const adminAgent = await loginAgent(built.app, adminEmail);
      communityId = (await createCommunity(adminAgent, 'Empty community')).id;
      await assignTechnician(adminAgent, communityId, technicianId);
      const question = await createQuestion(adminAgent, 'Is it there?');
      templateId = (
        await createActiveTemplate(adminAgent, 'Empty template', [question.id])
      ).id;
      await createElement(adminAgent, communityId, 'Hose reel', 'BIE');
    });

    afterAll(async () => {
      await built.app.close();
    });

    it('answers 409 NO_ACTIVE_ELEMENTS when the community only has another type, and creates no session', async () => {
      const agent = await loginAgent(built.app, technicianEmail);

      const response = await agent
        .post('/review-sessions')
        .send({ communityId, templateId })
        .expect(409);

      expect((response.body as ErrorBody).code).toBe('NO_ACTIVE_ELEMENTS');
      const own = await agent.get('/review-sessions').expect(200);
      expect(own.body).toEqual([]);
    });

    it('answers 409 NO_ACTIVE_ELEMENTS when the last element is decommissioned before signing, and the draft can be discarded', async () => {
      const adminAgent = await loginAgent(built.app, adminEmail);
      const element = await createElement(adminAgent, communityId, 'Only one');
      const agent = await loginAgent(built.app, technicianEmail);
      const session = await openSession(agent, communityId, templateId);
      await explainElement(agent, session.id, element.id);
      await adminAgent
        .patch(`/communities/${communityId}/inspectable-elements/${element.id}`)
        .send({ deactivated: true })
        .expect(200);

      const response = await agent
        .post(`/review-sessions/${session.id}/complete`)
        .expect(409);

      expect((response.body as ErrorBody).code).toBe('NO_ACTIVE_ELEMENTS');
      expect(built.sessionRepository.signatureStorageKeyOf(session.id)).toBe(
        null,
      );
      const stored = await agent
        .get(`/review-sessions/${session.id}`)
        .expect(200);
      expect((stored.body as SessionBody).status).toBe('draft');
      await agent.delete(`/review-sessions/${session.id}`).expect(204);
    });
  });
});
