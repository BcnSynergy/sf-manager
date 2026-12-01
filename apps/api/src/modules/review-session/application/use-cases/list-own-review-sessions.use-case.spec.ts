import { ReviewSession } from '../../domain/review-session.entity';
import { Community } from '../../../community/domain/community.entity';
import { InMemoryCommunityRepository } from '../../../community/application/use-cases/testing/in-memory-community.repository';
import { InMemoryChecklistQuestionRepository } from '../../../checklist-question/application/use-cases/testing/in-memory-checklist-question.repository';
import { InMemoryReviewTemplateRepository } from '../../../review-template/application/use-cases/testing/in-memory-review-template.repository';
import { ReviewTemplate } from '../../../review-template/domain/review-template.entity';
import { FakeCommunityScopeChecker } from './testing/fake-community-scope.checker';
import { InMemoryReviewSessionRepository } from './testing/in-memory-review-session.repository';
import { ListOwnReviewSessionsUseCase } from './list-own-review-sessions.use-case';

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

function community(deletedAt: Date | null = null): Community {
  return new Community({
    id: 'community-1',
    name: 'Building A',
    address: '1 Main St',
    locale: 'en',
    deletedAt,
  });
}

// design.md Open Questions ("GET /review-sessions returns the actor's draft
// sessions only") — completed-session history is out of scope for this
// slice.
describe('ListOwnReviewSessionsUseCase', () => {
  let repository: InMemoryReviewSessionRepository;
  let scopeChecker: FakeCommunityScopeChecker;
  let communityRepository: InMemoryCommunityRepository;
  let templateRepository: InMemoryReviewTemplateRepository;
  let useCase: ListOwnReviewSessionsUseCase;
  const actor = {
    userId: 'user-1',
    role: 'MAINTENANCE_TECHNICIAN' as const,
  };

  beforeEach(() => {
    repository = new InMemoryReviewSessionRepository();
    scopeChecker = new FakeCommunityScopeChecker();
    communityRepository = new InMemoryCommunityRepository();
    templateRepository = new InMemoryReviewTemplateRepository(
      new InMemoryChecklistQuestionRepository(),
    );
    useCase = new ListOwnReviewSessionsUseCase(
      repository,
      scopeChecker,
      communityRepository,
      templateRepository,
    );
  });

  it("returns the caller's draft sessions only", async () => {
    repository.seed(session({ id: 'draft-1' }));
    repository.seed(
      session({
        id: 'completed-1',
        status: 'completed',
        completedAt: new Date(),
      }),
    );
    repository.seed(session({ id: 'other-user', performedById: 'user-2' }));

    const result = await useCase.execute(actor);

    expect(result.map((s) => s.id)).toEqual(['draft-1']);
  });

  it('returns an empty list when the caller has no drafts (triangulation)', async () => {
    expect(await useCase.execute(actor)).toEqual([]);
  });

  // EN-270 (review-session-management "Own Session Reads Name Their
  // Context").
  it('names the community, the template and its frequency', async () => {
    repository.seed(session());
    scopeChecker.assign('user-1', 'community-1');
    communityRepository.seed(community());
    templateRepository.seed(
      new ReviewTemplate({
        id: 'template-1',
        elementType: 'EXTINGUISHER',
        frequency: 'QUARTERLY',
        name: 'Quarterly checks',
        version: 1,
        status: 'active',
        draftQuestionIds: [],
        createdAt: new Date(),
        deletedAt: null,
      }),
    );

    const [row] = await useCase.execute(actor);

    expect(row).toEqual({
      id: 'session-1',
      communityId: 'community-1',
      communityName: 'Building A',
      templateId: 'template-1',
      templateName: 'Quarterly checks',
      frequency: 'QUARTERLY',
      performedById: 'user-1',
      status: 'draft',
      startedAt: new Date('2026-09-07T00:00:00.000Z'),
      completedAt: null,
    });
  });

  it("gives each of several drafts its own names, and no name to the one outside the caller's communities", async () => {
    const pairs = [
      ['1', 'Building A', 'Quarterly checks', 'QUARTERLY'],
      ['2', 'Building B', 'Annual checks', 'ANNUAL'],
      ['3', 'Building C', 'Monthly checks', 'MONTHLY'],
    ] as const;
    for (const [n, communityName, templateName, frequency] of pairs) {
      repository.seed(
        session({
          id: `session-${n}`,
          communityId: `community-${n}`,
          templateId: `template-${n}`,
        }),
      );
      communityRepository.seed(
        new Community({
          id: `community-${n}`,
          name: communityName,
          address: '1 Main St',
          locale: 'en',
          deletedAt: null,
        }),
      );
      templateRepository.seed(
        new ReviewTemplate({
          id: `template-${n}`,
          elementType: 'EXTINGUISHER',
          frequency,
          name: templateName,
          version: 1,
          status: 'active',
          draftQuestionIds: [],
          createdAt: new Date(),
          deletedAt: null,
        }),
      );
    }
    scopeChecker.assign('user-1', 'community-1');
    scopeChecker.assign('user-1', 'community-3');

    const rows = await useCase.execute(actor);

    const named = new Map(
      rows.map((row) => [
        row.id,
        [row.communityName, row.templateName, row.frequency],
      ]),
    );
    expect(named).toEqual(
      new Map([
        ['session-1', ['Building A', 'Quarterly checks', 'QUARTERLY']],
        ['session-2', [null, 'Annual checks', 'ANNUAL']],
        ['session-3', ['Building C', 'Monthly checks', 'MONTHLY']],
      ]),
    );
  });

  it('lists a draft of a community the caller is no longer assigned to, without its name', async () => {
    repository.seed(session());
    scopeChecker.assign('user-1', 'community-2');
    communityRepository.seed(community());

    const [row] = await useCase.execute(actor);

    expect(row).toMatchObject({ id: 'session-1', communityName: null });
  });

  it('lists a draft whose community was soft-deleted and whose template cannot be resolved, with null names', async () => {
    repository.seed(session());
    scopeChecker.assign('user-1', 'community-1');
    communityRepository.seed(community(new Date()));

    const [row] = await useCase.execute(actor);

    expect(row).toMatchObject({
      id: 'session-1',
      communityName: null,
      templateName: null,
      frequency: null,
    });
  });
});
