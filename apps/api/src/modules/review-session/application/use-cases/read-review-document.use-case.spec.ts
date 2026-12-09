import { InMemoryChecklistQuestionRepository } from '../../../checklist-question/application/use-cases/testing/in-memory-checklist-question.repository';
import { InMemoryReviewTemplateRepository } from '../../../review-template/application/use-cases/testing/in-memory-review-template.repository';
import { ReviewTemplate } from '../../../review-template/domain/review-template.entity';
import { InMemoryOrganizationProfileRepository } from '../../../organization-profile/application/use-cases/testing/in-memory-organization-profile.repository';
import { OrganizationProfile } from '../../../organization-profile/domain/organization-profile.entity';
import { blankOrganizationProfileProps } from '../../../organization-profile/domain/organization-profile.fixture';
import { ElementReviewEntry } from '../../domain/element-review-entry.entity';
import { QuestionAnswer } from '../../domain/question-answer.entity';
import type { Role } from '../../../users/domain/role';
import { ReviewSession } from '../../domain/review-session.entity';
import { ReviewSessionNotFoundError } from '../../domain/errors/review-session-not-found.error';
import { InMemoryReviewSessionRepository } from './testing/in-memory-review-session.repository';
import { FakeCommunityScopeChecker } from './testing/fake-community-scope.checker';
import { FakeCompanyScopeChecker } from './testing/fake-company-scope.checker';
import { FakeManagerCapabilityChecker } from './testing/fake-manager-capability.checker';
import { ReviewHistoryAccessService } from '../services/review-history-access.service';
import { ReadReviewDocumentUseCase } from './read-review-document.use-case';

function buildTemplate(
  overrides: Partial<{ id: string }> = {},
): ReviewTemplate {
  return new ReviewTemplate({
    id: overrides.id ?? 'template-1',
    elementType: 'EXTINGUISHER',
    frequency: 'QUARTERLY',
    name: 'Template',
    status: 'active',
    version: 1,
    draftQuestionIds: [],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
  });
}

// design.md Decision 1: the use case's first call is loadCompletedForActor
// (the single throw site) — tests assert lookups run only after a session
// is loaded, and only with identifiers carried by that session (spec.md
// "Inclusive Name Lookups Run Only Inside the Scope Gate"). design.md
// "Entry enrichment and order": entries are sorted by
// `compareDocumentEntries` and answers by the frozen template's
// `answerOrder`.
describe('ReadReviewDocumentUseCase', () => {
  let sessionRepository: InMemoryReviewSessionRepository;
  let scopeChecker: FakeCommunityScopeChecker;
  let companyScopeChecker: FakeCompanyScopeChecker;
  let accessService: ReviewHistoryAccessService;
  let questionRepository: InMemoryChecklistQuestionRepository;
  let templateRepository: InMemoryReviewTemplateRepository;
  let profileRepository: InMemoryOrganizationProfileRepository;
  let useCase: ReadReviewDocumentUseCase;

  beforeEach(() => {
    sessionRepository = new InMemoryReviewSessionRepository();
    scopeChecker = new FakeCommunityScopeChecker();
    companyScopeChecker = new FakeCompanyScopeChecker();
    accessService = new ReviewHistoryAccessService(
      sessionRepository,
      scopeChecker,
      companyScopeChecker,
      new FakeManagerCapabilityChecker(),
    );
    questionRepository = new InMemoryChecklistQuestionRepository();
    templateRepository = new InMemoryReviewTemplateRepository(
      questionRepository,
    );
    profileRepository = new InMemoryOrganizationProfileRepository();
    useCase = new ReadReviewDocumentUseCase(accessService, templateRepository);
  });

  // spec.md "A rejected read issues no name lookup". TD-18 S-5: every
  // rejection cause the spec names (nonexistent, out of scope, draft), not
  // just the nonexistent one. A technician's scope is its own performed
  // sessions, so its "out of scope" is another performer's completed
  // session; the representative case also goes through the community scope
  // check (no assignment to the session's community) before rejecting.
  type RejectedRead = {
    role: Role;
    sessionId: string;
    seed?: { performedById: string; status: 'draft' | 'completed' };
  };

  it.each<[string, RejectedRead]>([
    [
      'nonexistent',
      { role: 'MAINTENANCE_TECHNICIAN', sessionId: 'nonexistent' },
    ],
    [
      'out of scope, technician',
      {
        role: 'MAINTENANCE_TECHNICIAN',
        sessionId: 'session-1',
        seed: { performedById: 'user-2', status: 'completed' },
      },
    ],
    [
      'out of scope, unassigned representative',
      {
        role: 'COMMUNITY_REPRESENTATIVE',
        sessionId: 'session-1',
        seed: { performedById: 'user-2', status: 'completed' },
      },
    ],
    [
      'draft',
      {
        role: 'MAINTENANCE_TECHNICIAN',
        sessionId: 'session-1',
        seed: { performedById: 'user-1', status: 'draft' },
      },
    ],
  ])(
    'a rejected read (%s) issues no template lookup',
    async (_cause, { role, sessionId, seed }) => {
      if (seed) {
        sessionRepository.seed(
          new ReviewSession({
            id: sessionId,
            communityId: 'community-1',
            templateId: 'template-1',
            performedById: seed.performedById,
            performedByCompanyId: 'company-1',
            status: seed.status,
            startedAt: new Date('2026-01-01T00:00:00.000Z'),
            completedAt:
              seed.status === 'completed'
                ? new Date('2026-01-02T00:00:00.000Z')
                : null,
            entries: [],
          }),
        );
      }
      const findFrozenSpy = jest.spyOn(
        templateRepository,
        'findFrozenWithSnapshot',
      );

      await expect(
        useCase.execute(sessionId, { userId: 'user-1', role }),
      ).rejects.toThrow(ReviewSessionNotFoundError);

      expect(findFrozenSpy).not.toHaveBeenCalled();
    },
  );

  // spec.md "The document carries all four parts", "A session without an
  // attributed company has no company", "The document exposes only the
  // letterhead fields", "A session completed before this change is signed
  // by its performer"
  it('carries labels, an empty-string fallback, a null company, the performer as signer and only the letterhead keys', async () => {
    const template = buildTemplate();
    templateRepository.seed(template, [
      { questionId: 'question-1', order: 1, text: 'Is the seal intact?' },
    ]);

    const reviewedEntry = ElementReviewEntry.reviewed({
      id: 'entry-1',
      reviewSessionId: 'session-1',
      inspectableElementId: 'element-1',
      answers: [
        new QuestionAnswer({
          id: 'answer-1',
          elementReviewEntryId: 'entry-1',
          questionId: 'question-1',
          answer: 'YES',
        }),
      ],
      recordedAt: new Date('2026-01-02T00:00:00.000Z'),
      frozenLabels: {
        code: 'EXT-001',
        name: 'Extinguisher',
        location: 'Ground floor',
      },
    });
    const unreviewedEntry = ElementReviewEntry.unreviewed({
      id: 'entry-2',
      reviewSessionId: 'session-1',
      inspectableElementId: 'element-unknown',
      observations: 'Inaccessible',
      recordedAt: new Date('2026-01-02T00:01:00.000Z'),
    });
    const session = new ReviewSession({
      id: 'session-1',
      communityId: 'community-1',
      templateId: template.id,
      performedById: 'user-1',
      // No performedByCompanyId — session without an attributed company.
      status: 'completed',
      startedAt: new Date('2026-01-01T00:00:00.000Z'),
      completedAt: new Date('2026-01-02T00:00:00.000Z'),
      performerName: 'Ana Garcia',
      frozenLabels: {
        letterheadName: 'ACME Maintenance',
        letterheadLegalName: 'ACME Maintenance S.L.',
        letterheadTaxId: 'B12345678',
        letterheadAddress: 'Calle Falsa 123',
        letterheadPhone: '+34 600 000 000',
        letterheadEmail: 'contact@acme.example',
        communityName: 'Sunset Towers',
        performerEmail: 'user-1@example.com',
      },
      entries: [reviewedEntry, unreviewedEntry],
    });
    sessionRepository.seed(session);
    scopeChecker.assign('user-1', 'community-1');

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.communityName).toBe('Sunset Towers');
    expect(result.maintenanceCompanyName).toBeNull();
    expect(result.performedById).toBe('user-1');
    expect(result.performedByEmail).toBe('user-1@example.com');
    // signer-name S6: the frozen name, next to the unchanged email.
    expect(result.performedByName).toBe('Ana Garcia');
    expect(result.completedAt).toEqual(session.completedAt);
    expect(result.status).toBe('completed');
    expect(result.template).toEqual({
      name: 'Template',
      elementType: 'EXTINGUISHER',
      frequency: 'QUARTERLY',
      version: 1,
    });

    expect(result.entries).toHaveLength(2);
    expect(result.entries[0]).toMatchObject({
      inspectableElementId: 'element-1',
      elementCode: 'EXT-001',
      elementName: 'Extinguisher',
      elementLocation: 'Ground floor',
      reviewed: true,
    });
    expect(result.entries[1]).toMatchObject({
      inspectableElementId: 'element-unknown',
      elementCode: null,
      elementName: null,
      elementLocation: null,
      reviewed: false,
      observations: 'Inaccessible',
    });

    expect(result.letterhead).toEqual({
      name: 'ACME Maintenance',
      legalName: 'ACME Maintenance S.L.',
      taxId: 'B12345678',
      address: 'Calle Falsa 123',
      phone: '+34 600 000 000',
      email: 'contact@acme.example',
      hasLogo: false,
    });
    expect(Object.keys(result.letterhead).sort()).toEqual([
      'address',
      'email',
      'hasLogo',
      'legalName',
      'name',
      'phone',
      'taxId',
    ]);
  });

  // spec.md "A blank profile does not block the document"
  it('a session with blank frozen letterhead text renders all six letterhead fields as empty strings', async () => {
    const template = buildTemplate();
    templateRepository.seed(template, [
      { questionId: 'question-1', order: 1, text: 'Is the seal intact?' },
    ]);
    const session = new ReviewSession({
      id: 'session-1',
      communityId: 'community-1',
      templateId: template.id,
      performedById: 'user-1',
      status: 'completed',
      startedAt: new Date('2026-01-01T00:00:00.000Z'),
      completedAt: new Date('2026-01-02T00:00:00.000Z'),
      entries: [],
    });
    sessionRepository.seed(session);
    scopeChecker.assign('user-1', 'community-1');

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.letterhead).toEqual({
      name: '',
      legalName: '',
      taxId: '',
      address: '',
      phone: '',
      email: '',
      hasLogo: false,
    });
    expect(result.entries).toEqual([]);
  });

  // organization-logo S8, review-document "The letterhead says whether a
  // logo exists": `hasLogo` only, never the stored key. label-snapshot S5:
  // it follows the logo frozen on the session, not the profile's current one.
  describe('hasLogo follows the logo frozen at completion (label-snapshot S4, S5)', () => {
    const actor = { userId: 'user-1', role: 'MAINTENANCE_TECHNICIAN' as Role };

    function seedSessionWithLogoKey(letterheadLogoKey: string | null): void {
      const template = buildTemplate();
      templateRepository.seed(template, []);
      sessionRepository.seed(
        new ReviewSession({
          id: 'session-1',
          communityId: 'community-1',
          templateId: template.id,
          performedById: 'user-1',
          status: 'completed',
          startedAt: new Date('2026-01-01T00:00:00.000Z'),
          completedAt: new Date('2026-01-02T00:00:00.000Z'),
          frozenLabels: { letterheadLogoKey },
          entries: [],
        }),
      );
      scopeChecker.assign('user-1', 'community-1');
    }

    it('the letterhead says a logo exists without exposing its key', async () => {
      seedSessionWithLogoKey('logos/logo-1.png');

      const result = await useCase.execute('session-1', actor);

      expect(result.letterhead.hasLogo).toBe(true);
      expect(JSON.stringify(result)).not.toContain('logos/logo-1.png');
    });

    it('is still true after the profile logo was removed', async () => {
      seedSessionWithLogoKey('logos/logo-1.png');
      await profileRepository.setLogoAssetId('logos/logo-1.png');
      await profileRepository.clearLogoAssetId('logos/logo-1.png');

      const result = await useCase.execute('session-1', actor);

      expect(result.letterhead.hasLogo).toBe(true);
    });

    it('is false without a frozen key even when the profile has a logo now', async () => {
      seedSessionWithLogoKey(null);
      await profileRepository.setLogoAssetId('logos/logo-2.png');

      const result = await useCase.execute('session-1', actor);

      expect(result.letterhead.hasLogo).toBe(false);
    });
  });

  // signer-name S6: a session completed before names were frozen has none.
  it('performedByName is null for a session without a frozen name', async () => {
    const template = buildTemplate();
    templateRepository.seed(template, []);
    sessionRepository.seed(
      new ReviewSession({
        id: 'session-1',
        communityId: 'community-1',
        templateId: template.id,
        performedById: 'user-1',
        status: 'completed',
        startedAt: new Date('2026-01-01T00:00:00.000Z'),
        completedAt: new Date('2026-01-02T00:00:00.000Z'),
        frozenLabels: { performerEmail: 'user-1@example.com' },
        entries: [],
      }),
    );
    scopeChecker.assign('user-1', 'community-1');

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.performedByName).toBeNull();
    expect(result.performedByEmail).toBe('user-1@example.com');
  });

  // reviewer-signature T3, review-document "The Document Says Whether the
  // Session Has a Signature": `hasSignature` only, never the copy's key.
  it.each([
    [
      'a session signed with a signature copy',
      'review-signatures/s-1.png',
      true,
    ],
    ['a session signed before the signature existed', null, false],
  ])(
    'hasSignature for %s',
    async (_label, signatureStorageKey: string | null, expected: boolean) => {
      const template = buildTemplate();
      templateRepository.seed(template, []);
      sessionRepository.seed(
        new ReviewSession({
          id: 'session-1',
          communityId: 'community-1',
          templateId: template.id,
          performedById: 'user-1',
          status: 'completed',
          startedAt: new Date('2026-01-01T00:00:00.000Z'),
          completedAt: new Date('2026-01-02T00:00:00.000Z'),
          signatureStorageKey,
          entries: [],
        }),
      );
      scopeChecker.assign('user-1', 'community-1');

      const result = await useCase.execute('session-1', {
        userId: 'user-1',
        role: 'MAINTENANCE_TECHNICIAN',
      });

      expect(result.hasSignature).toBe(expected);
      expect(JSON.stringify(result)).not.toContain('review-signatures');
      expect(JSON.stringify(result)).not.toContain('signatureStorageKey');
    },
  );

  // spec.md "Deleted context still labels the document" (company half): a
  // recorded company id that resolves no row renders '' (fallback owned by
  // the use case, never the port — design.md "Fallbacks and letterhead").
  it('a recorded company id with no frozen name renders an empty-string company name', async () => {
    const template = buildTemplate();
    templateRepository.seed(template, [
      { questionId: 'question-1', order: 1, text: 'Is the seal intact?' },
    ]);
    const session = new ReviewSession({
      id: 'session-1',
      communityId: 'community-1',
      templateId: template.id,
      performedById: 'user-1',
      performedByCompanyId: 'company-missing',
      status: 'completed',
      startedAt: new Date('2026-01-01T00:00:00.000Z'),
      completedAt: new Date('2026-01-02T00:00:00.000Z'),
      entries: [],
    });
    sessionRepository.seed(session);
    scopeChecker.assign('user-1', 'community-1');
    // Deliberately no frozen company name.

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.maintenanceCompanyName).toBe('');
  });

  // spec.md "Entries and answers are returned in a deterministic order":
  // element code ascending, code-less last, ties broken by recordedAt then
  // entry id; each entry's answers ordered by the frozen template's
  // question order.
  it('orders entries by element code ascending, code-less last, and answers by the frozen question order', async () => {
    const template = buildTemplate();
    templateRepository.seed(template, [
      { questionId: 'question-2', order: 2, text: 'Is it charged?' },
      { questionId: 'question-1', order: 1, text: 'Is the seal intact?' },
    ]);
    // 'element-unresolved' carries no frozen labels — code-less, sorts last
    // regardless of insertion order below.

    const entryB = ElementReviewEntry.reviewed({
      id: 'entry-b',
      reviewSessionId: 'session-1',
      inspectableElementId: 'element-b',
      answers: [
        new QuestionAnswer({
          id: 'answer-b-2',
          elementReviewEntryId: 'entry-b',
          questionId: 'question-2',
          answer: 'YES',
        }),
        new QuestionAnswer({
          id: 'answer-b-1',
          elementReviewEntryId: 'entry-b',
          questionId: 'question-1',
          answer: 'NO',
        }),
      ],
      recordedAt: new Date('2026-01-02T00:01:00.000Z'),
      frozenLabels: {
        code: 'EXT-002',
        name: 'Extinguisher B',
        location: 'First floor',
      },
    });
    const entryUnresolved = ElementReviewEntry.unreviewed({
      id: 'entry-unresolved',
      reviewSessionId: 'session-1',
      inspectableElementId: 'element-unresolved',
      observations: 'Inaccessible',
      recordedAt: new Date('2026-01-02T00:02:00.000Z'),
    });
    const entryA = ElementReviewEntry.reviewed({
      id: 'entry-a',
      reviewSessionId: 'session-1',
      inspectableElementId: 'element-a',
      answers: [
        new QuestionAnswer({
          id: 'answer-a-1',
          elementReviewEntryId: 'entry-a',
          questionId: 'question-1',
          answer: 'YES',
        }),
      ],
      recordedAt: new Date('2026-01-02T00:00:00.000Z'),
      frozenLabels: {
        code: 'EXT-001',
        name: 'Extinguisher A',
        location: 'Ground floor',
      },
    });
    // Session entries are given in a deliberately arbitrary order — the
    // use case must produce a deterministic order regardless of input.
    const session = new ReviewSession({
      id: 'session-1',
      communityId: 'community-1',
      templateId: template.id,
      performedById: 'user-1',
      status: 'completed',
      startedAt: new Date('2026-01-01T00:00:00.000Z'),
      completedAt: new Date('2026-01-02T00:00:00.000Z'),
      entries: [entryUnresolved, entryB, entryA],
    });
    const originalEntriesOrder = [...session.entries];
    sessionRepository.seed(session);
    scopeChecker.assign('user-1', 'community-1');

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.entries.map((entry) => entry.inspectableElementId)).toEqual([
      'element-a',
      'element-b',
      'element-unresolved',
    ]);
    const entryBResult = result.entries.find(
      (entry) => entry.inspectableElementId === 'element-b',
    );
    expect(entryBResult?.answers.map((answer) => answer.questionId)).toEqual([
      'question-1',
      'question-2',
    ]);
    // The use case must sort a COPY — the aggregate's own entries array is
    // never reordered in place.
    expect(session.entries).toEqual(originalEntriesOrder);
  });

  // label-snapshot S5: the document reads the labels frozen on the session
  // and its entries; the live organization profile holds DIFFERENT text and
  // must not show up (the name and email directories are no longer injected).
  describe('frozen labels', () => {
    const frozenSession = (
      entries: ElementReviewEntry[],
      overrides: Partial<ConstructorParameters<typeof ReviewSession>[0]> = {},
    ) =>
      new ReviewSession({
        id: 'session-1',
        communityId: 'community-1',
        templateId: 'template-1',
        performedById: 'user-1',
        performedByCompanyId: 'company-1',
        status: 'completed',
        startedAt: new Date('2026-01-01T00:00:00.000Z'),
        completedAt: new Date('2026-01-02T00:00:00.000Z'),
        frozenLabels: {
          letterheadName: 'Frozen Name',
          letterheadLegalName: 'Frozen Legal S.L.',
          letterheadTaxId: 'B00000001',
          letterheadAddress: 'Frozen Street 1',
          letterheadPhone: '+34 111',
          letterheadEmail: 'frozen@acme.example',
          letterheadLogoKey: null,
          communityName: 'Frozen Community',
          maintenanceCompanyName: 'Frozen Company',
          performerEmail: 'frozen-performer@example.com',
        },
        entries,
        ...overrides,
      });

    const frozenEntry = (
      id: string,
      elementId: string,
      labels: {
        code: string | null;
        name: string | null;
        location: string | null;
      },
      recordedAt = new Date('2026-01-02T00:00:00.000Z'),
    ) =>
      ElementReviewEntry.unreviewed({
        id,
        reviewSessionId: 'session-1',
        inspectableElementId: elementId,
        observations: 'Inaccessible',
        recordedAt,
        frozenLabels: labels,
      });

    function seedLiveProfile(): void {
      templateRepository.seed(buildTemplate(), []);
      scopeChecker.assign('user-1', 'community-1');
      profileRepository.seed(
        new OrganizationProfile({
          ...blankOrganizationProfileProps,
          name: 'Live Name',
          legalName: 'Live Legal',
          taxId: 'LIVE',
          address: 'Live Address',
          phone: '000',
          email: 'live@acme.example',
        }),
      );
    }

    const actor = { userId: 'user-1', role: 'MAINTENANCE_TECHNICIAN' as Role };

    it('shows the frozen community, company, performer email and letterhead text, not the live ones', async () => {
      seedLiveProfile();
      sessionRepository.seed(frozenSession([]));

      const result = await useCase.execute('session-1', actor);

      expect(result.communityName).toBe('Frozen Community');
      expect(result.maintenanceCompanyName).toBe('Frozen Company');
      expect(result.performedByEmail).toBe('frozen-performer@example.com');
      expect(result.letterhead).toEqual({
        name: 'Frozen Name',
        legalName: 'Frozen Legal S.L.',
        taxId: 'B00000001',
        address: 'Frozen Street 1',
        phone: '+34 111',
        email: 'frozen@acme.example',
        hasLogo: false,
      });
    });

    it('shows the frozen element code, name and location on each entry', async () => {
      seedLiveProfile();
      sessionRepository.seed(
        frozenSession([
          frozenEntry('entry-1', 'element-1', {
            code: 'EXT-001',
            name: 'Frozen Extinguisher',
            location: 'Frozen Floor',
          }),
        ]),
      );

      const result = await useCase.execute('session-1', actor);

      expect(result.entries[0]).toMatchObject({
        elementCode: 'EXT-001',
        elementName: 'Frozen Extinguisher',
        elementLocation: 'Frozen Floor',
      });
    });

    it('an entry with NULL labels keeps the neutral fallbacks even when the live row exists', async () => {
      seedLiveProfile();
      sessionRepository.seed(
        frozenSession([
          frozenEntry('entry-1', 'element-1', {
            code: null,
            name: null,
            location: null,
          }),
        ]),
      );

      const result = await useCase.execute('session-1', actor);

      expect(result.entries[0]).toMatchObject({
        elementCode: null,
        elementName: null,
        elementLocation: null,
      });
    });

    it('a session without a company has a null company name even when a live company exists', async () => {
      seedLiveProfile();
      sessionRepository.seed(
        frozenSession([], {
          performedByCompanyId: null,
          frozenLabels: { communityName: 'Frozen Community' },
        }),
      );

      const result = await useCase.execute('session-1', actor);

      expect(result.maintenanceCompanyName).toBeNull();
    });

    it('NULL session labels render the existing fallbacks, never a live read', async () => {
      seedLiveProfile();
      sessionRepository.seed(
        frozenSession([], {
          frozenLabels: {},
          performedByCompanyId: 'company-1',
        }),
      );

      const result = await useCase.execute('session-1', actor);

      expect(result.communityName).toBe('');
      expect(result.performedByEmail).toBe('');
      expect(result.maintenanceCompanyName).toBe('');
      expect(result.letterhead).toEqual({
        name: '',
        legalName: '',
        taxId: '',
        address: '',
        phone: '',
        email: '',
        hasLogo: false,
      });
    });

    it('pairs each entry with its own frozen code, name and location when the entries are stored out of code order', async () => {
      seedLiveProfile();
      const labels = (code: string) => ({
        code,
        name: `Name ${code}`,
        location: `Place ${code}`,
      });
      sessionRepository.seed(
        frozenSession([
          frozenEntry('entry-c', 'element-c', labels('C')),
          frozenEntry('entry-a', 'element-a', labels('A')),
          frozenEntry('entry-b', 'element-b', labels('B')),
        ]),
      );

      const result = await useCase.execute('session-1', actor);

      expect(
        result.entries.map((entry) => [
          entry.inspectableElementId,
          entry.elementCode,
          entry.elementName,
          entry.elementLocation,
        ]),
      ).toEqual([
        ['element-a', 'A', 'Name A', 'Place A'],
        ['element-b', 'B', 'Name B', 'Place B'],
        ['element-c', 'C', 'Name C', 'Place C'],
      ]);
    });

    it('orders entries by the frozen code, code-less last, then recordedAt, then id', async () => {
      seedLiveProfile();
      const labels = (code: string | null) => ({
        code,
        name: code,
        location: code,
      });
      sessionRepository.seed(
        frozenSession([
          frozenEntry('entry-none', 'element-1', labels(null)),
          frozenEntry('entry-b', 'element-2', labels('B')),
          frozenEntry(
            'entry-a2',
            'element-3',
            labels('A'),
            new Date('2026-01-02T00:02:00.000Z'),
          ),
          frozenEntry(
            'entry-a1',
            'element-4',
            labels('A'),
            new Date('2026-01-02T00:01:00.000Z'),
          ),
        ]),
      );

      const result = await useCase.execute('session-1', actor);

      expect(result.entries.map((entry) => entry.inspectableElementId)).toEqual(
        ['element-4', 'element-3', 'element-2', 'element-1'],
      );
    });
  });

  it('propagates ReviewSessionNotFoundError for an out-of-scope session', async () => {
    await expect(
      useCase.execute('nonexistent', {
        userId: 'user-1',
        role: 'MAINTENANCE_TECHNICIAN',
      }),
    ).rejects.toThrow(ReviewSessionNotFoundError);
  });
});
