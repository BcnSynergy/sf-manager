import { detectSignatureFormat } from '../../modules/reviewer-signature/domain/reviewer-signature';
// In-memory fakes implement async ports without awaiting anything.
/* eslint-disable @typescript-eslint/require-await */
import { EmailAlreadyInUseError } from '../../modules/users/domain/errors/email-already-in-use.error';
import type { ManagerCapability } from '../../modules/users/domain/manager-capability';
import { User } from '../../modules/users/domain/user.entity';
import { MaintenanceCompany } from '../../modules/maintenance-company/domain/maintenance-company.entity';
import { ReviewTemplate } from '../../modules/review-template/domain/review-template.entity';
import { ChecklistQuestionNotFoundError } from '../../modules/checklist-question/domain/errors/checklist-question-not-found.error';
import { ReviewTemplateEmptyError } from '../../modules/review-template/domain/errors/review-template-empty.error';
import { CommunityNotInScopeError } from '../../modules/review-session/domain/errors/community-not-in-scope.error';
import type { ReviewFrequency } from '@sf-manager/validation';
import {
  DEV_DATASET,
  type DevDataset,
  type SeededFrequency,
} from './dev-dataset';
import { buildDevSignaturePng } from './dev-seed-signature';
import {
  runDevSeed,
  runSessionGuarded,
  backdatedSessionTimes,
  seedDevDataset,
  type DevSeedDeps,
} from './seed-dev-dataset';

type Seeded = SeededFrequency;

const NOW = new Date('2026-01-01T00:00:00Z');
const TECHNICIAN = 'technician@sf-manager.example';
const MANAGER = 'manager@sf-manager.example';

type Input<K extends keyof DevSeedDeps> = DevSeedDeps[K] extends {
  execute(input: infer I): unknown;
}
  ? I
  : never;

interface World {
  companies: MaintenanceCompany[];
  users: User[];
  communities: { id: string; name: string }[];
  // 'communityId|userId' keys, whatever the assignment state.
  assignments: Set<string>;
  elements: { id: string; communityId: string; name: string }[];
  questions: { id: string; elementType: string; text: string }[];
  templates: ReviewTemplate[];
  // Frozen snapshot size per template id; defaults to 3.
  snapshotSizes: Map<string, number>;
  // Frozen snapshot questions per template id; overrides snapshotSizes.
  snapshotQuestions: Map<string, { questionId: string; text: string }[]>;
  // Fixed code per element name created through the fixed-code path.
  createdElementCodes: Map<string, string>;
  backdated: { sessionId: string; daysAgo: number }[];
  profileUpdates: Input<'updateProfile'>[];
  addedRepresentatives: Input<'addRepresentative'>[];
  addedTechnicians: Input<'addTechnician'>[];
  createdElements: Input<'createElement'>[];
  createdDrafts: Input<'createDraftTemplate'>[];
  templateQuestionSets: Input<'setTemplateQuestions'>[];
  activated: string[];
  createdCompanies: Parameters<DevSeedDeps['createCompany']['execute']>[0][];
  createdUsers: Parameters<DevSeedDeps['createUser']['execute']>[0][];
  updates: Parameters<DevSeedDeps['updateUser']['execute']>[0][];
  // Emails whose create call throws the given error.
  createUserFails: Map<string, Error>;
  sessions: FakeSession[];
  recorded: {
    sessionId: string;
    elementId: string;
    input: Parameters<DevSeedDeps['recordEntry']['execute']>[2];
    actor: Parameters<DevSeedDeps['recordEntry']['execute']>[3];
  }[];
  opened: Parameters<DevSeedDeps['openSession']['execute']>[0][];
  completedIds: string[];
  // reviewer-signature T2: the registered signature key per user id, the
  // stored bytes per key, and the signature keys present when each session
  // completed.
  signatureKeys: Map<string, string>;
  storedFiles: Map<string, Buffer>;
  signedWhenCompleted: Record<string, string[]>;
  // Performer ids whose open call throws the given error.
  openFails: Map<string, Error>;
  // Errors the template use cases throw, by template id.
  setQuestionsFails: Map<string, Error>;
  activateFails: Map<string, Error>;
  deps: DevSeedDeps;
}

interface FakeSession {
  id: string;
  performedById: string;
  communityId: string;
  templateId: string;
  status: 'draft' | 'completed';
  elementIds: string[];
}

// In-memory fake of the seed's ports and use cases. `create*` mutate the
// same lists the lookups read, like the real adapters do.
function buildWorld(
  seed: {
    companies?: MaintenanceCompany[];
    users?: User[];
    communities?: World['communities'];
    assignments?: string[];
    elements?: World['elements'];
    questions?: World['questions'];
    templates?: ReviewTemplate[];
    sessions?: FakeSession[];
  } = {},
): World {
  const world = {
    companies: [...(seed.companies ?? [])],
    users: [...(seed.users ?? [])],
    communities: [...(seed.communities ?? [])],
    assignments: new Set(seed.assignments ?? []),
    elements: [...(seed.elements ?? [])],
    questions: [...(seed.questions ?? [])],
    templates: [...(seed.templates ?? [])],
    sessions: [...(seed.sessions ?? [])],
    snapshotSizes: new Map<string, number>(),
    snapshotQuestions: new Map(),
    createdElementCodes: new Map<string, string>(),
    backdated: [],
    profileUpdates: [],
    addedRepresentatives: [],
    addedTechnicians: [],
    createdElements: [],
    createdDrafts: [],
    templateQuestionSets: [],
    activated: [],
    createdCompanies: [],
    createdUsers: [],
    updates: [],
    createUserFails: new Map<string, Error>(),
    recorded: [],
    opened: [],
    completedIds: [],
    signatureKeys: new Map<string, string>(),
    storedFiles: new Map<string, Buffer>(),
    signedWhenCompleted: {},
    openFails: new Map<string, Error>(),
    setQuestionsFails: new Map<string, Error>(),
    activateFails: new Map<string, Error>(),
  } as unknown as World;

  world.deps = {
    companyRepository: { findAll: async () => [...world.companies] },
    userRepository: {
      findByEmail: async (email) =>
        world.users.find((u) => u.email === email) ?? null,
    },
    createCompany: {
      execute: async (input) => {
        world.createdCompanies.push(input);
        const id = `company-${world.companies.length + 1}`;
        world.companies.push(
          new MaintenanceCompany({ id, ...input, deletedAt: null }),
        );
        return { id };
      },
    },
    createUser: {
      execute: async (input) => {
        world.createdUsers.push(input);
        const failure = world.createUserFails.get(input.email);
        if (failure) {
          throw failure;
        }
        const id = `user-${world.users.length + 1}`;
        world.users.push(
          new User({
            fullName: 'Test User',
            id,
            email: input.email,
            passwordHash: 'hash',
            role: input.role,
            createdAt: NOW,
            updatedAt: NOW,
            deletedAt: null,
            maintenanceCompanyId: input.maintenanceCompanyId ?? null,
          }),
        );
        return { id, managerCapabilities: [] };
      },
    },
    updateUser: {
      execute: async (input) => {
        world.updates.push(input);
        return {};
      },
    },
    updateProfile: {
      execute: async (changes) => {
        world.profileUpdates.push(changes);
      },
    },
    communityRepository: {
      findAll: async () => [...world.communities] as never,
    },
    createCommunity: {
      execute: async (input) => {
        const id = `community-${world.communities.length + 1}`;
        world.communities.push({ id, name: input.name });
        return { id };
      },
    },
    representativeRepository: {
      findByCommunityAndUser: async (communityId, userId) =>
        world.assignments.has(`${communityId}|${userId}`)
          ? ({} as never)
          : null,
    },
    technicianRepository: {
      findByCommunityAndUser: async (communityId, userId) =>
        world.assignments.has(`${communityId}|${userId}`)
          ? ({} as never)
          : null,
    },
    addRepresentative: {
      execute: async (input) => {
        world.addedRepresentatives.push(input);
        world.assignments.add(`${input.communityId}|${input.userId}`);
      },
    },
    addTechnician: {
      execute: async (input) => {
        world.addedTechnicians.push(input);
        world.assignments.add(`${input.communityId}|${input.userId}`);
      },
    },
    elementRepository: {
      findAllByCommunity: async (communityId) =>
        world.elements.filter((e) => e.communityId === communityId) as never,
      findActiveByCommunityAndType: async (communityId) =>
        world.elements.filter((e) => e.communityId === communityId) as never,
    },
    createElement: {
      execute: async (input) => {
        world.createdElements.push(input);
        world.elements.push({
          id: `element-${world.elements.length + 1}`,
          communityId: input.communityId,
          name: input.name,
        });
      },
    },
    createElementWithCode: (code) => ({
      execute: async (input) => {
        world.createdElementCodes.set(input.name, code);
        await world.deps.createElement.execute(input);
      },
    }),
    questionRepository: { findAll: async () => [...world.questions] as never },
    createQuestion: {
      execute: async (input) => {
        const id = `question-${world.questions.length + 1}`;
        world.questions.push({ id, ...input });
        return { id };
      },
    },
    templateRepository: {
      findAll: async () => [...world.templates],
      findFrozenWithSnapshot: async (id) =>
        ({
          id,
          questions:
            world.snapshotQuestions.get(id) ??
            Array.from(
              { length: world.snapshotSizes.get(id) ?? 3 },
              (_, i) => ({
                questionId: `${id}-q${i}`,
                text: `${id}-q${i}`,
              }),
            ),
        }) as never,
    },
    createDraftTemplate: {
      execute: async (input) => {
        world.createdDrafts.push(input);
        const id = `draft-${input.frequency.toLowerCase()}`;
        world.templates.push(
          template('draft', input.name, id, input.frequency),
        );
        return { id };
      },
    },
    setTemplateQuestions: {
      execute: async (input) => {
        const failure = world.setQuestionsFails.get(input.templateId);
        if (failure) {
          throw failure;
        }
        world.templateQuestionSets.push(input);
      },
    },
    activateTemplate: {
      execute: async (id) => {
        const failure = world.activateFails.get(id);
        if (failure) {
          throw failure;
        }
        world.activated.push(id);
        const draft = world.templates.find((t) => t.id === id)!;
        world.templates = [
          ...world.templates.filter((t) => t.id !== id),
          template('active', draft.name, id, draft.frequency),
        ];
        return {};
      },
    },
    sessionRepository: {
      findDraftsByPerformer: async (userId) =>
        world.sessions.filter(
          (x) => x.performedById === userId && x.status === 'draft',
        ) as never,
      findCompletedForPerformer: async (userId) =>
        world.sessions.filter(
          (x) => x.performedById === userId && x.status === 'completed',
        ) as never,
      findByIdForPerformer: async (id) => {
        const found = world.sessions.find((x) => x.id === id);
        return (found && {
          ...found,
          entries: found.elementIds.map((e) => ({ inspectableElementId: e })),
        }) as never;
      },
    },
    openSession: {
      execute: async (input) => {
        const failure = world.openFails.get(input.performedById);
        if (failure) {
          throw failure;
        }
        world.opened.push(input);
        const id = `session-${world.sessions.length + 1}`;
        world.sessions.push({
          id,
          performedById: input.performedById,
          communityId: input.communityId,
          templateId: input.templateId,
          status: 'draft',
          elementIds: [],
        });
        return { id };
      },
    },
    recordEntry: {
      execute: async (sessionId, elementId, input, actor) => {
        world.recorded.push({ sessionId, elementId, input, actor });
        world.sessions
          .find((x) => x.id === sessionId)!
          .elementIds.push(elementId);
      },
    },
    signatureRepository: {
      findByUserId: async (userId) => {
        const storageKey = world.signatureKeys.get(userId);
        return storageKey
          ? { userId, storageKey, updatedAt: new Date() }
          : null;
      },
      save: async (userId, storageKey) => {
        world.signatureKeys.set(userId, storageKey);
        return { userId, storageKey, updatedAt: new Date() };
      },
    },
    fileStorage: {
      put: async (key, content) => {
        world.storedFiles.set(key, content);
      },
    },
    backdateSession: async (sessionId, daysAgo) => {
      world.backdated.push({ sessionId, daysAgo });
    },
    completeSession: {
      execute: async (sessionId, actor) => {
        world.signedWhenCompleted[sessionId] = world.signatureKeys.has(
          actor.userId,
        )
          ? [world.signatureKeys.get(actor.userId)!]
          : [];
        world.completedIds.push(sessionId);
        world.sessions.find((x) => x.id === sessionId)!.status = 'completed';
      },
    },
  };
  return world;
}

function existingCompanies(): MaintenanceCompany[] {
  return DEV_DATASET.companies.map(
    (c, i) =>
      new MaintenanceCompany({ id: `c${i + 1}`, ...c, deletedAt: null }),
  );
}

function existingUser(
  email: string,
  overrides: {
    role?: User['role'];
    maintenanceCompanyId?: string | null;
    managerCapabilities?: ManagerCapability[];
  } = {},
): User {
  const dev = DEV_DATASET.users.find((u) => u.email === email)!;
  const companyIndex = DEV_DATASET.companies.findIndex(
    (c) => c.taxId === dev.companyTaxId,
  );
  const companyId = companyIndex === -1 ? null : `c${companyIndex + 1}`;
  return new User({
    fullName: 'Test User',
    id: `existing-${email}`,
    email,
    passwordHash: 'hash',
    role: overrides.role ?? dev.role,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    maintenanceCompanyId:
      overrides.maintenanceCompanyId !== undefined
        ? overrides.maintenanceCompanyId
        : companyId,
    managerCapabilities: overrides.managerCapabilities ?? [],
  });
}

function fullyExistingWorld(): World {
  return buildWorld({
    companies: existingCompanies(),
    users: DEV_DATASET.users.map((u) =>
      existingUser(u.email, {
        managerCapabilities: u.managerCapabilities ?? [],
      }),
    ),
  });
}

describe('seedDevDataset', () => {
  it('creates both companies and all six users on an empty database', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.createdCompanies).toEqual(DEV_DATASET.companies);
    expect(world.createdUsers.map((u) => u.email)).toEqual(
      DEV_DATASET.users.map((u) => u.email),
    );
    for (const created of world.createdUsers) {
      expect(created.password).toBe(DEV_DATASET.password);
    }
    expect(world.createdUsers.map((u) => u.fullName)).toEqual(
      DEV_DATASET.users.map((u) => u.fullName),
    );
  });

  it('resolves each maintenance user to the id of its seeded company', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    const idByTaxId = new Map(world.companies.map((c) => [c.taxId, c.id]));
    const byEmail = (email: string) =>
      world.createdUsers.find((u) => u.email === email)!;
    expect(byEmail(TECHNICIAN).maintenanceCompanyId).toBe(
      idByTaxId.get('B99000001'),
    );
    expect(byEmail('technician2@sf-manager.example').maintenanceCompanyId).toBe(
      idByTaxId.get('B99000002'),
    );
    expect(
      byEmail('rep@sf-manager.example').maintenanceCompanyId,
    ).toBeUndefined();
  });

  it('skips companies and users that already exist and creates nothing', async () => {
    const world = fullyExistingWorld();
    const log = jest.fn();

    await seedDevDataset(world.deps, DEV_DATASET, log);

    expect(world.createdCompanies).toEqual([]);
    expect(world.createdUsers).toEqual([]);
    expect(world.updates).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(`User ${TECHNICIAN} already exists`),
    );
  });

  it('creates only what is missing (partial data completed)', async () => {
    const world = buildWorld({
      companies: existingCompanies().slice(0, 1),
      users: [existingUser(TECHNICIAN)],
    });

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.createdCompanies.map((c) => c.taxId)).toEqual(['B99000002']);
    expect(world.createdUsers.map((u) => u.email)).not.toContain(TECHNICIAN);
    expect(world.createdUsers).toHaveLength(DEV_DATASET.users.length - 1);
  });

  describe('drift', () => {
    it('blocks a drifted user: warns, does not create or grant, continues', async () => {
      const world = buildWorld({
        companies: existingCompanies(),
        // The legacy dev technician: right email, no company.
        users: [existingUser(TECHNICIAN, { maintenanceCompanyId: null })],
      });
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(
            `WARN.*${TECHNICIAN}.*company is none.*migrate reset.*db seed`,
          ),
        ),
      );
      expect(world.createdUsers.map((u) => u.email)).not.toContain(TECHNICIAN);
      // The rest of the dataset still ran.
      expect(world.createdUsers).toHaveLength(DEV_DATASET.users.length - 1);
      // The drifted row is not repaired; only the created manager is granted.
      expect(world.updates.map((u) => u.id)).not.toContain(
        `existing-${TECHNICIAN}`,
      );
      expect(world.updates).toHaveLength(1);
    });

    it('does not grant a capability to a drifted user', async () => {
      const world = buildWorld({
        companies: existingCompanies(),
        users: [existingUser(MANAGER, { role: 'COMMUNITY_REPRESENTATIVE' })],
      });

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.updates).toEqual([]);
    });
  });

  describe('soft-deleted email', () => {
    it('warns, blocks that user and keeps seeding the rest', async () => {
      const world = buildWorld();
      world.createUserFails.set(TECHNICIAN, new EmailAlreadyInUseError());
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`WARN.*${TECHNICIAN}.*migrate reset.*db seed`),
        ),
      );
      // The other five users were still created.
      expect(world.users).toHaveLength(DEV_DATASET.users.length - 1);
    });

    it('propagates any other error from user creation', async () => {
      const world = buildWorld();
      world.createUserFails.set(TECHNICIAN, new Error('database is down'));

      await expect(
        seedDevDataset(world.deps, DEV_DATASET, jest.fn()),
      ).rejects.toThrow('database is down');
    });
  });

  describe('VIEW_ALL_REVIEWS grant', () => {
    it('grants the capability to a freshly created manager', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      const created = world.users.find((u) => u.email === MANAGER)!;
      expect(world.updates).toEqual([
        { id: created.id, managerCapabilities: ['VIEW_ALL_REVIEWS'] },
      ]);
    });

    it('grants it to an existing manager that lacks it', async () => {
      const world = fullyExistingWorld();
      world.users = world.users.map((u) =>
        u.email === MANAGER ? existingUser(MANAGER) : u,
      );

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.updates).toEqual([
        {
          id: `existing-${MANAGER}`,
          managerCapabilities: ['VIEW_ALL_REVIEWS'],
        },
      ]);
    });

    it('does not update a manager that already holds it', async () => {
      const world = fullyExistingWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.updates).toEqual([]);
    });

    it('never grants a capability to the manager without one', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      const noCap = world.users.find(
        (u) => u.email === 'manager-nocap@sf-manager.example',
      )!;
      expect(world.updates.map((u) => u.id)).not.toContain(noCap.id);
    });
  });
});

const NORTH = 'Dev Seed Residences North';
const SOUTH = 'Dev Seed Residences South';
const REP = 'rep@sf-manager.example';
const TECHNICIAN_2 = 'technician2@sf-manager.example';
const [QUARTERLY_TEMPLATE, ANNUAL_TEMPLATE] = DEV_DATASET.templates;

function template(
  status: 'draft' | 'active' | 'retired',
  name: string,
  id: string,
  frequency: ReviewFrequency = 'QUARTERLY',
): ReviewTemplate {
  return new ReviewTemplate({
    id,
    elementType: 'EXTINGUISHER',
    frequency,
    name,
    version: status === 'draft' ? null : 1,
    status,
    draftQuestionIds: [],
    createdAt: NOW,
    deletedAt: null,
  });
}

describe('seedDevDataset catalog', () => {
  const idOf = (world: World, name: string) =>
    world.communities.find((c) => c.name === name)!.id;
  const userId = (world: World, email: string) =>
    world.users.find((u) => u.email === email)!.id;

  it('overwrites the organization profile on every run', async () => {
    const world = fullyExistingWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.profileUpdates).toEqual([
      DEV_DATASET.profile,
      DEV_DATASET.profile,
    ]);
  });

  describe('communities', () => {
    it('creates both communities on an empty database', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.communities.map((c) => c.name)).toEqual([NORTH, SOUTH]);
    });

    it('skips a community that already exists by name', async () => {
      const world = buildWorld({
        communities: [{ id: 'c-north', name: NORTH }],
      });
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(world.communities.map((c) => c.name)).toEqual([NORTH, SOUTH]);
      expect(log).toHaveBeenCalledWith(
        `Community ${NORTH} already exists, skipping.`,
      );
    });
  });

  describe('assignments', () => {
    it('assigns the representative and technicians by resolved ids', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.addedRepresentatives).toEqual([
        {
          communityId: idOf(world, NORTH),
          userId: userId(world, REP),
        },
      ]);
      expect(world.addedTechnicians).toEqual([
        {
          communityId: idOf(world, NORTH),
          userId: userId(world, TECHNICIAN),
        },
        {
          communityId: idOf(world, SOUTH),
          userId: userId(world, TECHNICIAN),
        },
        {
          communityId: idOf(world, SOUTH),
          userId: userId(world, TECHNICIAN_2),
        },
      ]);
    });

    it('never re-adds an existing assignment, whatever its state', async () => {
      const world = fullyExistingWorld();
      world.communities = [
        { id: 'c-north', name: NORTH },
        { id: 'c-south', name: SOUTH },
      ];
      world.assignments = new Set([
        `c-north|existing-${REP}`,
        `c-north|existing-${TECHNICIAN}`,
      ]);

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.addedRepresentatives).toEqual([]);
      expect(world.addedTechnicians).toEqual([
        { communityId: 'c-south', userId: `existing-${TECHNICIAN}` },
        { communityId: 'c-south', userId: `existing-${TECHNICIAN_2}` },
      ]);
    });

    it('skips every assignment of a drifted user and logs it', async () => {
      const world = buildWorld({
        companies: existingCompanies(),
        users: [existingUser(TECHNICIAN, { maintenanceCompanyId: null })],
      });
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(world.addedTechnicians.map((a) => a.userId)).toEqual([
        userId(world, TECHNICIAN_2),
      ]);
      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`WARN.*${TECHNICIAN}.*assignment.*skipp`),
        ),
      );
      // The rest of the catalog still ran.
      expect(world.addedRepresentatives).toHaveLength(1);
      expect(world.activated).toHaveLength(2);
    });

    it('skips every assignment of a user whose email is held by a soft-deleted row', async () => {
      const world = buildWorld();
      world.createUserFails.set(REP, new EmailAlreadyInUseError());

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.addedRepresentatives).toEqual([]);
      expect(world.addedTechnicians).toHaveLength(3);
    });
  });

  describe('elements', () => {
    it('creates every element under its community, resolved by name', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(
        world.createdElements.map((e) => [e.communityId, e.name]).sort(),
      ).toEqual(
        DEV_DATASET.elements
          .map((e) => [idOf(world, e.communityName), e.name])
          .sort(),
      );
      expect(world.createdElements[0]).toMatchObject({
        elementType: 'EXTINGUISHER',
        installedAt: '2024-01-15',
      });
    });

    it('skips an element that already exists in its community', async () => {
      const first = DEV_DATASET.elements.find(
        (e) => e.communityName === NORTH,
      )!;
      const world = buildWorld({
        communities: [{ id: 'c-north', name: NORTH }],
        elements: [{ id: 'e-first', communityId: 'c-north', name: first.name }],
      });

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.createdElements.map((e) => e.name)).not.toContain(
        first.name,
      );
      expect(world.createdElements).toHaveLength(
        DEV_DATASET.elements.length - 1,
      );
    });
  });

  describe('questions', () => {
    it('creates every question once', async () => {
      const world = buildWorld();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.questions.map((q) => q.text)).toEqual(
        DEV_DATASET.questions.map((q) => q.text),
      );
    });

    it('skips a question that already exists by element type and text', async () => {
      const world = buildWorld({
        questions: [
          {
            id: 'q-existing',
            elementType: 'EXTINGUISHER',
            text: DEV_DATASET.questions[0].text,
          },
        ],
      });

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.questions).toHaveLength(DEV_DATASET.questions.length);
    });
  });

  describe('templates', () => {
    it('creates a draft per frequency, sets the seeded questions in order and activates each', async () => {
      const world = buildWorld();

      const outcomes = await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(outcomes).toEqual({ QUARTERLY: 'create', ANNUAL: 'create' });
      expect(world.createdDrafts).toEqual(DEV_DATASET.templates);
      expect(world.templateQuestionSets).toEqual([
        {
          templateId: 'draft-quarterly',
          questionIds: world.questions.map((q) => q.id),
        },
        {
          templateId: 'draft-annual',
          questionIds: world.questions.map((q) => q.id),
        },
      ]);
      expect(world.activated).toEqual(['draft-quarterly', 'draft-annual']);
    });

    it('resolves the seeded question ids even when a question already existed', async () => {
      const world = buildWorld({
        questions: [
          {
            id: 'q-existing',
            elementType: 'EXTINGUISHER',
            text: DEV_DATASET.questions[1].text,
          },
        ],
      });

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(world.templateQuestionSets).toHaveLength(2);
      for (const { questionIds } of world.templateQuestionSets) {
        expect(questionIds).toHaveLength(DEV_DATASET.questions.length);
        expect(questionIds[1]).toBe('q-existing');
      }
    });

    it('finishes a seeded draft without creating another for its lineage', async () => {
      const world = buildWorld({
        templates: [template('draft', QUARTERLY_TEMPLATE.name, 'draft-seed')],
      });

      const outcomes = await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(outcomes).toEqual({
        QUARTERLY: 'finish-draft',
        ANNUAL: 'create',
      });
      expect(world.createdDrafts).toEqual([ANNUAL_TEMPLATE]);
      expect(world.templateQuestionSets.map((s) => s.templateId)).toEqual([
        'draft-seed',
        'draft-annual',
      ]);
      expect(world.activated).toEqual(['draft-seed', 'draft-annual']);
    });

    it('uses a usable active template and writes nothing for its lineage', async () => {
      const world = buildWorld({
        templates: [template('active', 'Other name', 'active-1')],
      });

      const outcomes = await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(outcomes).toEqual({ QUARTERLY: 'use-active', ANNUAL: 'create' });
      expect(world.createdDrafts).toEqual([ANNUAL_TEMPLATE]);
      expect(world.activated).toEqual(['draft-annual']);
    });

    it('uses both usable active templates and writes no template at all', async () => {
      const world = buildWorld({
        templates: [
          template('active', 'Other quarterly', 'active-q'),
          template('active', 'Other annual', 'active-a', 'ANNUAL'),
        ],
      });

      const outcomes = await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(outcomes).toEqual({
        QUARTERLY: 'use-active',
        ANNUAL: 'use-active',
      });
      expect(world.createdDrafts).toEqual([]);
      expect(world.templateQuestionSets).toEqual([]);
      expect(world.activated).toEqual([]);
    });

    it('leaves a foreign draft untouched and warns', async () => {
      const world = buildWorld({
        templates: [template('draft', 'Not a seed name', 'draft-foreign')],
      });
      const log = jest.fn();

      const outcomes = await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(outcomes.QUARTERLY).toBe('skip-foreign-draft');
      expect(world.createdDrafts).toEqual([ANNUAL_TEMPLATE]);
      expect(world.activated).toEqual(['draft-annual']);
      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(/WARN.*draft-foreign.*not a seed draft/),
      );
    });

    describe('finishing a seed draft', () => {
      const seedDraft = (frequency: Seeded = 'QUARTERLY') =>
        template(
          'draft',
          DEV_DATASET.templates.find((t) => t.frequency === frequency)!.name,
          'draft-seed',
          frequency,
        );

      it.each([
        [
          'setTemplateQuestions',
          (w: World) =>
            w.setQuestionsFails.set(
              'draft-seed',
              new ChecklistQuestionNotFoundError(),
            ),
          /WARN.*draft-seed.*ChecklistQuestionNotFoundError/,
        ],
        [
          'activateTemplate',
          (w: World) =>
            w.activateFails.set('draft-seed', new ReviewTemplateEmptyError()),
          /WARN.*draft-seed.*ReviewTemplateEmptyError/,
        ],
      ])(
        'skips with a warning when %s throws an expected error',
        async (_name, fail, warning) => {
          const world = buildWorld({ templates: [seedDraft()] });
          fail(world);
          const log = jest.fn();

          const outcomes = await seedDevDataset(world.deps, DEV_DATASET, log);

          expect(outcomes.QUARTERLY).toBe('skip-unfinishable-draft');
          expect(world.createdDrafts).toEqual([ANNUAL_TEMPLATE]);
          expect(world.activated).toEqual(['draft-annual']);
          expect(world.templates.map((t) => [t.frequency, t.status])).toEqual([
            ['QUARTERLY', 'draft'],
            ['ANNUAL', 'active'],
          ]);
          expect((log.mock.calls as [string][]).map(([l]) => l)).toContainEqual(
            expect.stringMatching(warning),
          );
        },
      );

      it('an unfinishable ANNUAL draft blocks only the ANNUAL lineage', async () => {
        const world = buildWorld({ templates: [seedDraft('ANNUAL')] });
        world.activateFails.set('draft-seed', new ReviewTemplateEmptyError());

        const outcomes = await seedDevDataset(
          world.deps,
          DEV_DATASET,
          jest.fn(),
        );

        expect(outcomes).toEqual({
          QUARTERLY: 'create',
          ANNUAL: 'skip-unfinishable-draft',
        });
        expect(world.activated).toEqual(['draft-quarterly']);
        expect(world.templates.map((t) => [t.frequency, t.status])).toEqual([
          ['ANNUAL', 'draft'],
          ['QUARTERLY', 'active'],
        ]);
      });

      it('propagates an error that is not an expected domain error', async () => {
        const world = buildWorld({ templates: [seedDraft()] });
        world.activateFails.set('draft-seed', new Error('database is down'));

        await expect(
          seedDevDataset(world.deps, DEV_DATASET, jest.fn()),
        ).rejects.toThrow('database is down');
      });
    });

    describe('an active template without questions', () => {
      it('leaves a QUARTERLY one untouched and warns, creating the ANNUAL one', async () => {
        const world = buildWorld({
          templates: [template('active', 'Empty one', 'active-empty')],
        });
        world.snapshotSizes.set('active-empty', 0);
        const log = jest.fn();

        const outcomes = await seedDevDataset(world.deps, DEV_DATASET, log);

        expect(outcomes).toEqual({
          QUARTERLY: 'skip-unusable-active',
          ANNUAL: 'create',
        });
        expect(world.createdDrafts).toEqual([ANNUAL_TEMPLATE]);
        expect(log).toHaveBeenCalledWith(
          expect.stringMatching(/WARN.*active-empty.*no questions/),
        );
      });

      it('leaves an ANNUAL one untouched and warns, creating the QUARTERLY one', async () => {
        const world = buildWorld({
          templates: [
            template('active', 'Empty annual', 'active-empty', 'ANNUAL'),
          ],
        });
        world.snapshotSizes.set('active-empty', 0);
        const log = jest.fn();

        const outcomes = await seedDevDataset(world.deps, DEV_DATASET, log);

        expect(outcomes).toEqual({
          QUARTERLY: 'create',
          ANNUAL: 'skip-unusable-active',
        });
        expect(world.createdDrafts).toEqual([QUARTERLY_TEMPLATE]);
        expect(log).toHaveBeenCalledWith(
          expect.stringMatching(/WARN.*active-empty.*no questions/),
        );
      });
    });
  });
});

describe('runSessionGuarded', () => {
  it('logs a warning naming the label and the error, then returns', async () => {
    const log = jest.fn();

    await runSessionGuarded('open session of a in B', log, async () => {
      throw new CommunityNotInScopeError();
    });

    expect(log).toHaveBeenCalledTimes(1);
    const [[line]] = log.mock.calls as [[string]];
    expect(line).toMatch(/^WARN: skipped open session of a in B: /);
    expect(line).toContain('CommunityNotInScopeError');
  });

  it('propagates an error that is not an expected domain error', async () => {
    await expect(
      runSessionGuarded('x', jest.fn(), async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });
});

describe('seedDevDataset sessions', () => {
  const TECHNICIAN = 'technician@sf-manager.example';
  const idOfUser = (world: World, email: string) =>
    world.users.find((u) => u.email === email)!.id;
  const idOfCommunity = (world: World, name: string) =>
    world.communities.find((c) => c.name === name)!.id;
  const elementName = (world: World, id: string) =>
    world.elements.find((e) => e.id === id)!.name;
  const recordedFor = (world: World, sessionId: string) =>
    world.recorded.filter((r) => r.sessionId === sessionId);
  const linesOf = (log: jest.Mock) =>
    (log.mock.calls as [string][]).map(([line]) => line);

  it('opens, records and completes the four planned sessions and leaves the draft open', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(
      world.opened.map((o) => [o.performedById, o.communityId, o.role]),
    ).toEqual([
      [
        idOfUser(world, TECHNICIAN),
        idOfCommunity(world, NORTH),
        'MAINTENANCE_TECHNICIAN',
      ],
      [
        idOfUser(world, TECHNICIAN),
        idOfCommunity(world, SOUTH),
        'MAINTENANCE_TECHNICIAN',
      ],
      [
        idOfUser(world, TECHNICIAN_2),
        idOfCommunity(world, SOUTH),
        'MAINTENANCE_TECHNICIAN',
      ],
      [
        idOfUser(world, TECHNICIAN),
        idOfCommunity(world, NORTH),
        'MAINTENANCE_TECHNICIAN',
      ],
      [
        idOfUser(world, REP),
        idOfCommunity(world, NORTH),
        'COMMUNITY_REPRESENTATIVE',
      ],
    ]);
    expect(world.opened.map((o) => o.templateId)).toEqual([
      'draft-quarterly',
      'draft-quarterly',
      'draft-quarterly',
      'draft-annual',
      'draft-quarterly',
    ]);
    expect(world.sessions.map((x) => [x.status, x.elementIds.length])).toEqual([
      ['completed', 2],
      ['completed', 2],
      ['completed', 2],
      ['completed', 2],
      ['draft', 1],
    ]);
    expect(world.completedIds).toEqual([
      'session-1',
      'session-2',
      'session-3',
      'session-4',
    ]);
  });

  // reviewer-signature T2: completing a session requires the performer's
  // signature, so the seed registers one for every seeded performer first.
  it('registers a valid PNG signature for each performer before completing their sessions', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    const performerIds = new Set(world.sessions.map((x) => x.performedById));
    expect(performerIds.size).toBe(3);
    for (const userId of performerIds) {
      const key = world.signatureKeys.get(userId)!;
      expect(key).toMatch(/^signatures\/.+\.png$/);
      expect(detectSignatureFormat(world.storedFiles.get(key)!)).toEqual({
        extension: 'png',
        contentType: 'image/png',
      });
    }
    for (const sessionId of world.completedIds) {
      expect(world.signedWhenCompleted[sessionId]).toHaveLength(1);
    }
  });

  it('keeps a signature the performer already registered and writes no file for it', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    const technicianId = idOfUser(world, TECHNICIAN);
    world.signatureKeys.set(technicianId, 'signatures/qa-own.png');
    world.storedFiles.clear();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.signatureKeys.get(technicianId)).toBe('signatures/qa-own.png');
    expect(world.storedFiles.size).toBe(0);
  });

  it('records the planned outcomes by element name as the performer', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    const south = recordedFor(world, 'session-2');
    expect(south.map((r) => elementName(world, r.elementId))).toEqual([
      'Dev Seed Extinguisher South Lobby',
      'Dev Seed Extinguisher South Garage',
    ]);
    expect(south[0].actor).toEqual({
      userId: idOfUser(world, TECHNICIAN),
      role: 'MAINTENANCE_TECHNICIAN',
    });
    expect(south[0].input).toEqual({
      kind: 'reviewed',
      answers: [
        { questionId: 'draft-quarterly-q0', value: 'NO' },
        { questionId: 'draft-quarterly-q1', value: 'YES' },
        { questionId: 'draft-quarterly-q2', value: 'YES' },
      ],
    });
    expect(south[1].input).toMatchObject({ kind: 'unreviewed' });
    expect(recordedFor(world, 'session-1').map((r) => r.input)).toEqual(
      Array(2).fill({
        kind: 'reviewed',
        answers: [0, 1, 2].map((i) => ({
          questionId: `draft-quarterly-q${i}`,
          value: 'YES',
        })),
      }),
    );
  });

  it('answers the ANNUAL session against the ANNUAL template snapshot', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    const annual = recordedFor(world, 'session-4');
    expect(annual.map((r) => elementName(world, r.elementId))).toEqual([
      'Dev Seed Extinguisher North Lobby',
      'Dev Seed Extinguisher North Garage',
    ]);
    expect(annual[0].actor).toEqual({
      userId: idOfUser(world, TECHNICIAN),
      role: 'MAINTENANCE_TECHNICIAN',
    });
    expect(annual[0].input).toEqual({
      kind: 'reviewed',
      answers: [0, 1, 2].map((i) => ({
        questionId: `draft-annual-q${i}`,
        value: 'YES',
      })),
    });
  });

  it('a second run changes nothing and logs no seeded line and no warning', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    const opened = world.opened.length;
    const recorded = world.recorded.length;
    const log = jest.fn();

    await seedDevDataset(world.deps, DEV_DATASET, log);

    expect(world.opened).toHaveLength(opened);
    expect(world.recorded).toHaveLength(recorded);
    expect(world.completedIds).toHaveLength(4);
    const lines = linesOf(log);
    expect(lines.filter((l) => l.startsWith('Seeded'))).toEqual([]);
    expect(lines.filter((l) => l.startsWith('WARN'))).toEqual([]);
    expect(lines).toContain(
      `Session of ${TECHNICIAN} in ${NORTH} already exists, skipping.`,
    );
  });

  it('resumes a draft with its own template and records only the missing entries', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    // Rewind session 1: bound to an older template, Lobby already recorded
    // (as if QA had edited it), Garage missing.
    const first = world.sessions[0];
    first.status = 'draft';
    first.templateId = 'old-template';
    world.templates.push(template('retired', 'Old', 'old-template'));
    first.elementIds = first.elementIds.slice(0, 1);
    world.recorded.length = 0;
    world.opened.length = 0;
    world.completedIds.length = 0;

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.opened).toEqual([]);
    expect(world.recorded.map((r) => elementName(world, r.elementId))).toEqual([
      'Dev Seed Extinguisher North Garage',
    ]);
    expect(world.recorded[0].input).toMatchObject({
      answers: [{ questionId: 'old-template-q0' }, {}, {}],
    });
    expect(world.completedIds).toEqual([first.id]);
  });

  it('warns and skips resuming a draft whose own template has no questions', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    const first = world.sessions[0];
    first.status = 'draft';
    first.templateId = 'empty-template';
    world.templates.push(template('retired', 'Empty', 'empty-template'));
    first.elementIds = first.elementIds.slice(0, 1);
    world.snapshotSizes.set('empty-template', 0);
    world.recorded.length = 0;
    world.completedIds.length = 0;
    const log = jest.fn();

    await seedDevDataset(world.deps, DEV_DATASET, log);

    const warns = linesOf(log).filter((l) => l.startsWith('WARN: skipped'));
    expect(warns).toHaveLength(1);
    expect(warns[0]).toContain('ActiveTemplateNotFoundError');
    expect(world.recorded).toEqual([]);
    expect(world.completedIds).toEqual([]);
  });

  it('heals a session that crashed right after opening', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    const second = world.sessions[1];
    second.status = 'draft';
    second.elementIds = [];
    world.recorded.length = 0;
    world.completedIds.length = 0;

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(recordedFor(world, second.id)).toHaveLength(2);
    expect(world.completedIds).toEqual([second.id]);
    expect(world.sessions).toHaveLength(5);
  });

  it('covers an element QA added so a completed session can be completed', async () => {
    const world = buildWorld();
    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
    world.elements.push({
      id: 'qa-extra',
      communityId: idOfCommunity(world, NORTH),
      name: 'QA extinguisher',
    });
    const first = world.sessions[0];
    first.status = 'draft';
    world.recorded.length = 0;

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    expect(world.recorded.map((r) => r.elementId)).toEqual(['qa-extra']);
    expect(world.recorded[0].input).toMatchObject({ kind: 'reviewed' });
    expect(world.completedIds).toContain(first.id);
  });

  it('never completes the draft plan or covers extra elements for it', async () => {
    const world = buildWorld();

    await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

    const draft = world.sessions[4];
    expect(draft.status).toBe('draft');
    expect(world.completedIds).not.toContain(draft.id);
    expect(
      recordedFor(world, draft.id).map((r) => elementName(world, r.elementId)),
    ).toEqual(['Dev Seed Extinguisher North Lobby']);
  });

  it('warns and skips a failing session while the others still run', async () => {
    const world = buildWorld();
    // Ids exist only once users are created: fail the technician's opens.
    const create = world.deps.createUser.execute;
    world.deps.createUser.execute = async (input) => {
      const created = await create(input);
      if (input.email === TECHNICIAN) {
        world.openFails.set(created.id, new CommunityNotInScopeError());
      }
      return created;
    };
    const log = jest.fn();

    await seedDevDataset(world.deps, DEV_DATASET, log);

    const warns = linesOf(log).filter((l) =>
      l.startsWith('WARN: skipped open session'),
    );
    expect(warns).toHaveLength(3);
    expect(warns[0]).toContain(TECHNICIAN);
    expect(warns[0]).toContain(NORTH);
    expect(warns[0]).toContain('CommunityNotInScopeError');
    expect(world.sessions.map((x) => x.performedById)).toEqual([
      idOfUser(world, TECHNICIAN_2),
      idOfUser(world, REP),
    ]);
  });

  it('fails with a clear error when a session frequency has no seeded template', async () => {
    const world = buildWorld();
    const quarterlyOnly = {
      ...DEV_DATASET,
      templates: DEV_DATASET.templates.filter(
        (t) => t.frequency === 'QUARTERLY',
      ),
    };

    await expect(
      seedDevDataset(world.deps, quarterlyOnly, jest.fn()),
    ).rejects.toThrow(/Dev dataset has no ANNUAL template for the session/);
  });

  it('propagates a non-domain error from a session', async () => {
    const world = buildWorld();
    world.deps.openSession.execute = async () => {
      throw new Error('boom');
    };

    await expect(
      seedDevDataset(world.deps, DEV_DATASET, jest.fn()),
    ).rejects.toThrow('boom');
  });

  it('skips every session of a blocked performer and logs it', async () => {
    const world = buildWorld({
      companies: existingCompanies(),
      users: [existingUser(TECHNICIAN, { maintenanceCompanyId: null })],
    });
    const log = jest.fn();

    await seedDevDataset(world.deps, DEV_DATASET, log);

    expect(world.sessions.map((x) => x.performedById)).not.toContain(
      `existing-${TECHNICIAN}`,
    );
    expect(world.sessions).toHaveLength(2);
    expect(linesOf(log)).toContainEqual(
      expect.stringMatching(
        new RegExp(`^WARN: user ${TECHNICIAN} is blocked, so its .*session`),
      ),
    );
  });

  describe.each([
    ['skip-foreign-draft', () => template('draft', 'Not a seed name', 't-f')],
    ['skip-unusable-active', () => template('active', 'Empty one', 't-e')],
    [
      'skip-unfinishable-draft',
      () => template('draft', QUARTERLY_TEMPLATE.name, 't-u'),
    ],
  ])('with a QUARTERLY %s template', (kind, build) => {
    it('opens no new QUARTERLY session but still resumes an existing draft and opens the ANNUAL one', async () => {
      const world = buildWorld({
        templates: [build(), template('retired', 'Old', 'old-template')],
      });
      world.snapshotSizes.set('t-e', 0);
      if (kind === 'skip-unfinishable-draft') {
        world.activateFails.set('t-u', new ReviewTemplateEmptyError());
      }
      // First pass seeds the users: only the ANNUAL lineage is usable.
      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
      expect(world.opened.map((o) => o.templateId)).toEqual(['draft-annual']);
      world.sessions.push({
        id: 'legacy-draft',
        performedById: idOfUser(world, REP),
        communityId: idOfCommunity(world, NORTH),
        templateId: 'old-template',
        status: 'draft',
        elementIds: [],
      });
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(world.opened.map((o) => o.templateId)).toEqual(['draft-annual']);
      expect(recordedFor(world, 'legacy-draft')).toHaveLength(1);
      expect(linesOf(log)).toContainEqual(
        expect.stringContaining(`no usable template (${kind})`),
      );
    });
  });

  describe.each([
    [
      'skip-foreign-draft',
      () => template('draft', 'Not a seed name', 't-f', 'ANNUAL'),
    ],
    [
      'skip-unusable-active',
      () => template('active', 'Empty one', 't-e', 'ANNUAL'),
    ],
    [
      'skip-unfinishable-draft',
      () => template('draft', ANNUAL_TEMPLATE.name, 't-u', 'ANNUAL'),
    ],
  ])('with an ANNUAL %s template', (kind, build) => {
    it('skips only the ANNUAL session and still seeds the QUARTERLY ones', async () => {
      const world = buildWorld({ templates: [build()] });
      world.snapshotSizes.set('t-e', 0);
      if (kind === 'skip-unfinishable-draft') {
        world.activateFails.set('t-u', new ReviewTemplateEmptyError());
      }
      const log = jest.fn();

      await seedDevDataset(world.deps, DEV_DATASET, log);

      expect(world.opened.map((o) => o.templateId)).toEqual([
        'draft-quarterly',
        'draft-quarterly',
        'draft-quarterly',
        'draft-quarterly',
      ]);
      expect(world.completedIds).toHaveLength(3);
      expect(linesOf(log)).toContainEqual(
        expect.stringContaining(
          `no usable template (${kind}), so the new session of ${TECHNICIAN} in ${NORTH} is skipped`,
        ),
      );
    });
  });

  describe('one session per performer, community and frequency', () => {
    // technician@ already completed a QUARTERLY session in North against a
    // template version that has since been replaced by a newer active one.
    const withReplacedQuarterlyVersion = () => {
      const world = fullyExistingWorld();
      world.communities = [
        { id: 'c-north', name: NORTH },
        { id: 'c-south', name: SOUTH },
      ];
      world.templates = [
        template('retired', 'Old quarterly', 'old-template'),
        template('active', 'New quarterly', 'new-template'),
      ];
      world.sessions.push({
        id: 'earlier-quarterly',
        performedById: `existing-${TECHNICIAN}`,
        communityId: 'c-north',
        templateId: 'old-template',
        status: 'completed',
        elementIds: [],
      });
      return world;
    };
    const openedFor = (world: World) =>
      world.opened
        .filter(
          (o) =>
            o.performedById === `existing-${TECHNICIAN}` &&
            o.communityId === 'c-north',
        )
        .map((o) => o.templateId);

    it('opens the ANNUAL session next to the completed QUARTERLY one instead of skipping it as a duplicate', async () => {
      const world = withReplacedQuarterlyVersion();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(openedFor(world)).toEqual(['draft-annual']);
    });

    it('matches the replaced-version session by its frozen template frequency and opens no second QUARTERLY session', async () => {
      const world = withReplacedQuarterlyVersion();

      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());
      await seedDevDataset(world.deps, DEV_DATASET, jest.fn());

      expect(openedFor(world)).toEqual(['draft-annual']);
      expect(
        world.sessions.filter(
          (x) =>
            x.performedById === `existing-${TECHNICIAN}` &&
            x.communityId === 'c-north',
        ),
      ).toHaveLength(2);
    });
  });
});

describe('runDevSeed', () => {
  // Deps that fail loudly on any use: proves a closed gate touches nothing.
  const throwingDeps = new Proxy({} as DevSeedDeps, {
    get() {
      throw new Error('deps must not be touched when the gate is closed');
    },
  });

  it.each([
    ['production', 'NODE_ENV is "production"'],
    ['test', 'NODE_ENV is "test"'],
    [undefined, 'NODE_ENV is unset'],
  ])(
    'with NODE_ENV=%s calls no use case and logs the skip with the host',
    async (nodeEnv, expectedFragment) => {
      const log = jest.fn();

      const outcome = await runDevSeed(
        nodeEnv,
        'db.example:5432',
        throwingDeps,
        DEV_DATASET,
        log,
      );

      expect(outcome).toBe('skipped');
      expect(log).toHaveBeenCalledTimes(1);
      const [[line]] = log.mock.calls as [[string]];
      expect(line).toContain('Skipping dev seed data');
      expect(line).toContain(expectedFragment);
      expect(line).toContain('NODE_ENV=development');
      expect(line).toContain('Target database host: db.example:5432');
    },
  );

  it('with NODE_ENV=development logs the start line with the host and seeds', async () => {
    const world = buildWorld();
    const log = jest.fn();

    const outcome = await runDevSeed(
      'development',
      'localhost:5432',
      world.deps,
      DEV_DATASET,
      log,
    );

    expect(outcome).toBe('seeded');
    expect((log.mock.calls as [[string]])[0][0]).toBe(
      'Seeding dev data. Target database host: localhost:5432.',
    );
    expect(world.users).toHaveLength(DEV_DATASET.users.length);
  });
});

// demo-seed-data: the optional dataset fields the demo dataset uses. The dev
// dataset sets none of them, so its behavior above is unchanged.
describe('seedDevDataset optional dataset fields', () => {
  const dataset = (): DevDataset => structuredClone(DEV_DATASET);
  const templateIdOf = (frequency: SeededFrequency) =>
    `draft-${frequency.toLowerCase()}`;

  it('creates an element with a fixed code through the fixed-code use case, and the others through the default one', async () => {
    const data = dataset();
    const [first, ...rest] = data.elements;
    data.elements = [{ ...first, code: 'DEMMAEXT22' }, ...rest];
    const world = buildWorld();

    await seedDevDataset(world.deps, data, jest.fn());

    expect(world.createdElementCodes).toEqual(
      new Map([[first.name, 'DEMMAEXT22']]),
    );
    expect(world.createdElements.map((e) => e.name)).toEqual(
      data.elements.map((e) => e.name),
    );
    expect(world.createdElements[0]).not.toHaveProperty('code');
  });

  it('gives each template only the questions tagged with its frequency, in dataset order', async () => {
    const data = dataset();
    data.questions = [
      { elementType: 'EXTINGUISHER', frequencies: ['QUARTERLY'], text: 'A' },
      {
        elementType: 'EXTINGUISHER',
        frequencies: ['QUARTERLY', 'ANNUAL'],
        text: 'B',
      },
      { elementType: 'EXTINGUISHER', frequencies: ['ANNUAL'], text: 'C' },
    ];
    data.sessions = [];
    const world = buildWorld();

    await seedDevDataset(world.deps, data, jest.fn());

    const idOf = (text: string) =>
      world.questions.find((q) => q.text === text)!.id;
    expect(world.templateQuestionSets).toEqual([
      {
        templateId: templateIdOf('QUARTERLY'),
        questionIds: [idOf('A'), idOf('B')],
      },
      {
        templateId: templateIdOf('ANNUAL'),
        questionIds: [idOf('B'), idOf('C')],
      },
    ]);
  });

  it('answers NO only on the question named by noOn', async () => {
    const data = dataset();
    const session = data.sessions[1];
    const [entry] = session.entries;
    session.entries = [{ ...entry, outcome: 'NO', noOn: 'Seal intact?' }];
    const world = buildWorld();
    world.snapshotQuestions.set(templateIdOf(session.frequency), [
      { questionId: 'q-visible', text: 'Visible?' },
      { questionId: 'q-seal', text: 'Seal intact?' },
    ]);

    await seedDevDataset(world.deps, data, jest.fn());

    const recorded = world.recorded.find(
      (r) =>
        world.elements.find((e) => e.id === r.elementId)!.name ===
          entry.elementName &&
        r.actor.userId ===
          world.users.find((u) => u.email === session.performerEmail)!.id,
    )!;
    expect(recorded.input).toEqual({
      kind: 'reviewed',
      answers: [
        { questionId: 'q-visible', value: 'YES' },
        { questionId: 'q-seal', value: 'NO' },
      ],
    });
  });

  it('fails with a clear error when noOn names a question the template lacks', async () => {
    const data = dataset();
    const session = data.sessions[1];
    session.entries = [
      { ...session.entries[0], outcome: 'NO', noOn: 'Not in the template?' },
    ];
    const world = buildWorld();

    await expect(seedDevDataset(world.deps, data, jest.fn())).rejects.toThrow(
      'Not in the template?',
    );
  });

  it('backdates a newly completed session by its daysAgo, and only that one', async () => {
    const data = dataset();
    data.sessions[0] = { ...data.sessions[0], daysAgo: 40 };
    const world = buildWorld();

    await seedDevDataset(world.deps, data, jest.fn());

    expect(world.backdated).toEqual([
      { sessionId: world.completedIds[0], daysAgo: 40 },
    ]);
  });

  it('does not backdate again a session that already exists', async () => {
    const data = dataset();
    data.sessions[0] = { ...data.sessions[0], daysAgo: 40 };
    const world = buildWorld();
    await seedDevDataset(world.deps, data, jest.fn());
    world.backdated = [];

    await seedDevDataset(world.deps, data, jest.fn());

    expect(world.backdated).toEqual([]);
  });

  it('registers a signature with its own stroke for each user that has a signatureVariant, even one who performs no session', async () => {
    const data = dataset();
    const representative = data.users.find(
      (u) => u.role === 'COMMUNITY_REPRESENTATIVE',
    )!;
    representative.signatureVariant = 3;
    data.sessions = data.sessions.filter(
      (x) => x.performerEmail !== representative.email,
    );
    const world = buildWorld();

    await seedDevDataset(world.deps, data, jest.fn());

    const id = world.users.find((u) => u.email === representative.email)!.id;
    const key = world.signatureKeys.get(id)!;
    expect(world.storedFiles.get(key)).toEqual(buildDevSignaturePng(3));
  });
});

describe('seedDevDataset backdating', () => {
  const dataset = (): DevDataset => structuredClone(DEV_DATASET);

  it('never backdates a draft, even one with a daysAgo', async () => {
    const data = dataset();
    const draft = data.sessions.findIndex((s) => !s.complete);
    data.sessions[draft] = { ...data.sessions[draft], daysAgo: 7 };
    const world = buildWorld();

    await seedDevDataset(world.deps, data, jest.fn());

    expect(world.backdated).toEqual([]);
  });

  it('backdates a seed draft that the run resumes and completes', async () => {
    const data = dataset();
    data.sessions[0] = { ...data.sessions[0], daysAgo: 40 };
    const world = buildWorld();
    await seedDevDataset(world.deps, data, jest.fn());
    // Rewind it to a draft with one entry, as if a run had stopped midway.
    const first = world.sessions.find(
      (s) => s.id === world.backdated[0].sessionId,
    )!;
    first.status = 'draft';
    first.elementIds = first.elementIds.slice(0, 1);
    world.backdated = [];

    await seedDevDataset(world.deps, data, jest.fn());

    expect(world.backdated).toEqual([{ sessionId: first.id, daysAgo: 40 }]);
  });
});

describe('backdatedSessionTimes', () => {
  it('completes at 10:30 UTC daysAgo days before now, starts 30 minutes earlier and records 15 minutes in', () => {
    expect(backdatedSessionTimes(new Date('2026-11-27T04:00:00Z'), 60)).toEqual(
      {
        startedAt: new Date('2026-09-28T10:00:00Z'),
        recordedAt: new Date('2026-09-28T10:15:00Z'),
        completedAt: new Date('2026-09-28T10:30:00Z'),
      },
    );
  });
});
