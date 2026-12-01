import { Inject, Injectable } from '@nestjs/common';
import type { ReviewFrequency } from '@sf-manager/validation';
import {
  COMMUNITY_REPOSITORY,
  type CommunityRepository,
} from '../../../community/application/ports/community.repository.port';
import {
  REVIEW_TEMPLATE_REPOSITORY,
  type ReviewTemplateRepository,
} from '../../../review-template/application/ports/review-template.repository.port';
import {
  COMMUNITY_SCOPE_CHECKER,
  type CommunityScopeChecker,
} from '../../../../shared/application/authorization/community-scope.checker.port';
import type { ReviewSessionStatus } from '../../domain/review-session-status';
import {
  REVIEW_SESSION_REPOSITORY,
  type ReviewSessionRepository,
} from '../ports/review-session.repository.port';
import type { Actor } from '../services/session-access.service';

export interface OwnReviewSessionRow {
  id: string;
  communityId: string;
  communityName: string | null;
  templateId: string;
  templateName: string | null;
  frequency: ReviewFrequency | null;
  performedById: string;
  status: ReviewSessionStatus;
  startedAt: Date;
  completedAt: Date | null;
}

// design.md Open Questions ("GET /review-sessions returns the actor's draft
// sessions only") — completed-session history is arguably FR-008, out of
// scope for this slice; confirmed at sdd-verify's scope-guard check.
// `findDraftsByPerformer` already scopes to the caller, whatever their
// current assignments are, so losing one does not drop a draft from here.
//
// EN-270: each row is named. The community's name is only looked up while
// the caller is still assigned to it. Whatever cannot be resolved is `null`.
@Injectable()
export class ListOwnReviewSessionsUseCase {
  constructor(
    @Inject(REVIEW_SESSION_REPOSITORY)
    private readonly repository: ReviewSessionRepository,
    @Inject(COMMUNITY_SCOPE_CHECKER)
    private readonly communityScopeChecker: CommunityScopeChecker,
    @Inject(COMMUNITY_REPOSITORY)
    private readonly communityRepository: CommunityRepository,
    @Inject(REVIEW_TEMPLATE_REPOSITORY)
    private readonly templateRepository: ReviewTemplateRepository,
  ) {}

  async execute(actor: Actor): Promise<OwnReviewSessionRow[]> {
    const sessions = await this.repository.findDraftsByPerformer(actor.userId);
    if (sessions.length === 0) {
      return [];
    }

    const assignedIds = new Set(
      await this.communityScopeChecker.listAssignedCommunityIds(
        actor.userId,
        actor.role,
      ),
    );
    const communityIds = [
      ...new Set(sessions.map((session) => session.communityId)),
    ].filter((id) => assignedIds.has(id));
    const templateIds = [
      ...new Set(sessions.map((session) => session.templateId)),
    ];
    const [communities, templates] = await Promise.all([
      Promise.all(
        communityIds.map((id) => this.communityRepository.findById(id)),
      ),
      Promise.all(
        templateIds.map((id) => this.templateRepository.findById(id)),
      ),
    ]);
    const communityById = new Map(
      communityIds.map((id, index) => [id, communities[index]]),
    );
    const templateById = new Map(
      templateIds.map((id, index) => [id, templates[index]]),
    );

    return sessions.map((session) => {
      const template = templateById.get(session.templateId);
      return {
        id: session.id,
        communityId: session.communityId,
        communityName: communityById.get(session.communityId)?.name ?? null,
        templateId: session.templateId,
        templateName: template?.name ?? null,
        frequency: template?.frequency ?? null,
        performedById: session.performedById,
        status: session.status,
        startedAt: session.startedAt,
        completedAt: session.completedAt,
      };
    });
  }
}
