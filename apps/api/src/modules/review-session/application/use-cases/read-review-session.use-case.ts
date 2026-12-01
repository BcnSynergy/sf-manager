import { Inject, Injectable } from '@nestjs/common';
import type { ReviewFrequency } from '@sf-manager/validation';
import {
  COMMUNITY_REPOSITORY,
  type CommunityRepository,
} from '../../../community/application/ports/community.repository.port';
import {
  INSPECTABLE_ELEMENT_REPOSITORY,
  type InspectableElementRepository,
} from '../../../inspectable-element/application/ports/inspectable-element.repository.port';
import {
  REVIEW_TEMPLATE_REPOSITORY,
  type ReviewTemplateRepository,
} from '../../../review-template/application/ports/review-template.repository.port';
import type { AnswerValue } from '../../domain/answer-value';
import type { ReviewSessionStatus } from '../../domain/review-session-status';
import {
  Actor,
  SessionAccessService,
} from '../services/session-access.service';

export interface ReadReviewSessionEntry {
  inspectableElementId: string;
  elementCode: string | null;
  elementName: string | null;
  reviewed: boolean;
  observations: string | null;
  answers: Array<{ questionId: string; answer: AnswerValue }>;
  recordedAt: Date;
}

export interface ReadReviewSessionResult {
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
  entries: ReadReviewSessionEntry[];
  coverage: { reviewed: number; unreviewed: number };
}

// design.md Decision 11: "GET /review-sessions/:sessionId returns entries
// and coverage counts, not the question set" — the frozen question set is
// fetched per element instead (Phase 5). Reached exclusively through
// SessionAccess (Decision 4, Layer 3) — no other read path exists.
//
// EN-270 and EN-72: names are looked up after SessionAccess, so only for a
// session the actor may read. `findAllByCommunity` keeps decommissioned
// elements, unlike the reviewable lookups, so an element decommissioned
// after it was recorded is still named. What cannot be resolved is `null`.
@Injectable()
export class ReadReviewSessionUseCase {
  constructor(
    private readonly sessionAccess: SessionAccessService,
    @Inject(COMMUNITY_REPOSITORY)
    private readonly communityRepository: CommunityRepository,
    @Inject(REVIEW_TEMPLATE_REPOSITORY)
    private readonly templateRepository: ReviewTemplateRepository,
    @Inject(INSPECTABLE_ELEMENT_REPOSITORY)
    private readonly elementRepository: InspectableElementRepository,
  ) {}

  async execute(
    sessionId: string,
    actor: Actor,
  ): Promise<ReadReviewSessionResult> {
    const session = await this.sessionAccess.loadForActor(sessionId, actor);

    const [community, template, elements] = await Promise.all([
      this.communityRepository.findById(session.communityId),
      this.templateRepository.findById(session.templateId),
      this.elementRepository.findAllByCommunity(session.communityId),
    ]);
    const elementById = new Map(
      elements.map((element) => [element.id, element]),
    );

    const entries: ReadReviewSessionEntry[] = session.entries.map((entry) => ({
      inspectableElementId: entry.inspectableElementId,
      elementCode: elementById.get(entry.inspectableElementId)?.code ?? null,
      elementName: elementById.get(entry.inspectableElementId)?.name ?? null,
      reviewed: entry.answers.length > 0,
      observations: entry.observations,
      answers: entry.answers.map((answer) => ({
        questionId: answer.questionId,
        answer: answer.answer,
      })),
      recordedAt: entry.recordedAt,
    }));

    // design.md Decision 1: an entry is EXACTLY one of reviewed/unreviewed
    // by construction, so these two counts always sum to entries.length.
    const coverage = {
      reviewed: entries.filter((entry) => entry.reviewed).length,
      unreviewed: entries.filter((entry) => !entry.reviewed).length,
    };

    return {
      id: session.id,
      communityId: session.communityId,
      communityName: community?.name ?? null,
      templateId: session.templateId,
      templateName: template?.name ?? null,
      frequency: template?.frequency ?? null,
      performedById: session.performedById,
      status: session.status,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      entries,
      coverage,
    };
  }
}
