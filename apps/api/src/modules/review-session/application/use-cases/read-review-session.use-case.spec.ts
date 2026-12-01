import { ReviewSession } from '../../domain/review-session.entity';
import { ElementReviewEntry } from '../../domain/element-review-entry.entity';
import { QuestionAnswer } from '../../domain/question-answer.entity';
import { ReviewSessionNotFoundError } from '../../domain/errors/review-session-not-found.error';
import { Community } from '../../../community/domain/community.entity';
import { InMemoryCommunityRepository } from '../../../community/application/use-cases/testing/in-memory-community.repository';
import { InMemoryChecklistQuestionRepository } from '../../../checklist-question/application/use-cases/testing/in-memory-checklist-question.repository';
import { InMemoryInspectableElementRepository } from '../../../inspectable-element/application/use-cases/testing/in-memory-inspectable-element.repository';
import { InspectableElement } from '../../../inspectable-element/domain/inspectable-element.entity';
import { InMemoryReviewTemplateRepository } from '../../../review-template/application/use-cases/testing/in-memory-review-template.repository';
import { ReviewTemplate } from '../../../review-template/domain/review-template.entity';
import { SessionAccessService } from '../services/session-access.service';
import { InMemoryReviewSessionRepository } from './testing/in-memory-review-session.repository';
import { FakeCommunityScopeChecker } from './testing/fake-community-scope.checker';
import { ReadReviewSessionUseCase } from './read-review-session.use-case';

function session(overrides: Partial<ReviewSession> = {}): ReviewSession {
  return new ReviewSession({
    id: 'session-1',
    communityId: 'community-1',
    templateId: 'template-1',
    performedById: 'user-1',
    status: 'draft',
    startedAt: new Date('2026-09-07T00:00:00.000Z'),
    completedAt: null,
    ...overrides,
  });
}

// design.md Decision 11: "GET /review-sessions/:sessionId returns entries
// and coverage counts, not the question set" — reached exclusively through
// SessionAccess (design.md Decision 4, Layer 3).
describe('ReadReviewSessionUseCase', () => {
  let repository: InMemoryReviewSessionRepository;
  let scopeChecker: FakeCommunityScopeChecker;
  let sessionAccess: SessionAccessService;
  let communityRepository: InMemoryCommunityRepository;
  let templateRepository: InMemoryReviewTemplateRepository;
  let elementRepository: InMemoryInspectableElementRepository;
  let useCase: ReadReviewSessionUseCase;

  beforeEach(() => {
    repository = new InMemoryReviewSessionRepository();
    scopeChecker = new FakeCommunityScopeChecker();
    sessionAccess = new SessionAccessService(repository, scopeChecker);
    communityRepository = new InMemoryCommunityRepository();
    templateRepository = new InMemoryReviewTemplateRepository(
      new InMemoryChecklistQuestionRepository(),
    );
    elementRepository = new InMemoryInspectableElementRepository();
    useCase = new ReadReviewSessionUseCase(
      sessionAccess,
      communityRepository,
      templateRepository,
      elementRepository,
    );
  });

  it('returns the session with entries and coverage counts', async () => {
    const reviewed = session();
    reviewed.recordEntry(
      ElementReviewEntry.reviewed({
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
        recordedAt: new Date(),
      }),
    );
    reviewed.recordEntry(
      ElementReviewEntry.unreviewed({
        id: 'entry-2',
        reviewSessionId: 'session-1',
        inspectableElementId: 'element-2',
        observations: 'Room sealed, could not access',
        recordedAt: new Date(),
      }),
    );
    repository.seed(reviewed);
    scopeChecker.assign('user-1', 'community-1');

    const result = await useCase.execute('session-1', {
      userId: 'user-1',
      role: 'MAINTENANCE_TECHNICIAN',
    });

    expect(result.id).toBe('session-1');
    expect(result.status).toBe('draft');
    expect(result.entries).toHaveLength(2);
    expect(result.coverage).toEqual({ reviewed: 1, unreviewed: 1 });
  });

  it('rejects an out-of-scope session with ReviewSessionNotFoundError', async () => {
    repository.seed(session());
    // Not assigned via scopeChecker.

    await expect(
      useCase.execute('session-1', {
        userId: 'user-1',
        role: 'MAINTENANCE_TECHNICIAN',
      }),
    ).rejects.toThrow(ReviewSessionNotFoundError);
  });

  // EN-270 and EN-72 (review-session-management "Own Session Reads Name
  // Their Context").
  describe('names', () => {
    function element(
      id: string,
      overrides: Partial<InspectableElement> = {},
    ): InspectableElement {
      return new InspectableElement({
        id,
        communityId: 'community-1',
        elementType: 'EXTINGUISHER',
        name: `Name of ${id}`,
        description: null,
        location: 'Lobby',
        installedAt: new Date('2025-01-01T00:00:00.000Z'),
        serialNumber: null,
        deletedAt: null,
        code: `CODE-${id}`,
        deactivatedAt: null,
        ...overrides,
      });
    }

    function seedSession(elementIds: string[]): void {
      const draft = session();
      for (const elementId of elementIds) {
        draft.recordEntry(
          ElementReviewEntry.unreviewed({
            id: `entry-${elementId}`,
            reviewSessionId: 'session-1',
            inspectableElementId: elementId,
            observations: 'No access',
            recordedAt: new Date(),
          }),
        );
      }
      repository.seed(draft);
      scopeChecker.assign('user-1', 'community-1');
    }

    function read() {
      return useCase.execute('session-1', {
        userId: 'user-1',
        role: 'MAINTENANCE_TECHNICIAN',
      });
    }

    it('names the community, the template, its frequency and each recorded element, decommissioned ones included', async () => {
      seedSession(['active', 'decommissioned']);
      communityRepository.seed(
        new Community({
          id: 'community-1',
          name: 'Building A',
          address: '1 Main St',
          locale: 'en',
          deletedAt: null,
        }),
      );
      templateRepository.seed(
        new ReviewTemplate({
          id: 'template-1',
          elementType: 'EXTINGUISHER',
          frequency: 'ANNUAL',
          name: 'Annual checks',
          version: 1,
          status: 'active',
          draftQuestionIds: [],
          createdAt: new Date(),
          deletedAt: null,
        }),
      );
      elementRepository.seed(element('active'));
      elementRepository.seed(
        element('decommissioned', { deactivatedAt: new Date() }),
      );

      const result = await read();

      expect(result).toMatchObject({
        communityName: 'Building A',
        templateName: 'Annual checks',
        frequency: 'ANNUAL',
      });
      expect(
        result.entries.map(
          ({ inspectableElementId, elementCode, elementName }) => ({
            inspectableElementId,
            elementCode,
            elementName,
          }),
        ),
      ).toEqual([
        {
          inspectableElementId: 'active',
          elementCode: 'CODE-active',
          elementName: 'Name of active',
        },
        {
          inspectableElementId: 'decommissioned',
          elementCode: 'CODE-decommissioned',
          elementName: 'Name of decommissioned',
        },
      ]);
    });

    it('returns null for whatever cannot be resolved', async () => {
      seedSession(['deleted']);
      elementRepository.seed(element('deleted', { deletedAt: new Date() }));

      const result = await read();

      expect(result).toMatchObject({
        communityName: null,
        templateName: null,
        frequency: null,
      });
      expect(result.entries).toEqual([
        expect.objectContaining({ elementCode: null, elementName: null }),
      ]);
    });
  });
});
