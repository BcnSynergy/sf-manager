import { Inject, Injectable } from '@nestjs/common';
import {
  COMMUNITY_REPOSITORY,
  type CommunityRepository,
} from '../../../community/application/ports/community.repository.port';
import {
  USER_DIRECTORY,
  type UserDirectory,
} from '../ports/user-directory.port';
import type { Actor } from '../services/session-access.service';
import { ReviewHistoryAccessService } from '../services/review-history-access.service';

export interface ReviewHistoryRow {
  id: string;
  communityId: string;
  communityName: string;
  performedById: string;
  performedByEmail: string;
  // EN-294: the full name frozen on the session at signing, null when the
  // session has none (the client then shows the email).
  performedByName: string | null;
  startedAt: Date;
  completedAt: Date;
}

// review-history design.md Decision 6 / File Changes: scope -> rows +
// community-name map. `communityName` is resolved by calling the existing
// CommunityRepository.findById ONCE PER DISTINCT community appearing in
// the actor's scoped result — not per row (same accepted cardinality
// GetReviewScopeUseCase already runs, design.md Decision 6). Order is
// preserved exactly as returned by ReviewHistoryAccessService (already
// `completedAt DESC, id DESC` from the repository, design.md Decision 3).
//
// review-history-company-scope/design.md Decision 8: `performedByEmail` is
// resolved by ONE `UserDirectory.findEmailsByIds` call over the distinct
// `performedById` values in the result — a company-wide list can span many
// technicians, unlike the per-community loop above, so this is a single
// batched call, not N. Unresolvable ⇒ `''`.
@Injectable()
export class ListReviewHistoryUseCase {
  constructor(
    private readonly reviewHistoryAccessService: ReviewHistoryAccessService,
    @Inject(COMMUNITY_REPOSITORY)
    private readonly communityRepository: CommunityRepository,
    @Inject(USER_DIRECTORY)
    private readonly userDirectory: UserDirectory,
  ) {}

  // EN-240: `limit` keeps the first N sessions of the scoped list, which
  // is newest first, BEFORE community names and emails are resolved, so a
  // limited request only looks up what it returns. The scoped query itself
  // still reads every session (pushing the limit into the repository is a
  // later option that would not change this contract).
  async execute(
    actor: Actor,
    options: { limit?: number } = {},
  ): Promise<ReviewHistoryRow[]> {
    const scoped = await this.reviewHistoryAccessService.listForActor(actor);
    const sessions =
      options.limit === undefined ? scoped : scoped.slice(0, options.limit);

    // review-history-admin-scope PR1 fix-up (4R fresh-context review
    // CRITICAL #2, post-b8fb5a9): this loop was previously bounded by a
    // single community/company scope; SYSTEM_ADMIN's installation-wide
    // branch removes that bound, so the sequential `for`-`await` became an
    // unbounded N+1. `CommunityRepository` has no `findByIds` batch method
    // and this is the only caller shaped to need one — adding a new port
    // method (and its Prisma + in-memory implementations) to a different
    // bounded context for one caller would be disproportionate scope for a
    // fix-up (ADR-006). `Promise.all` fires the same N `findById` calls
    // concurrently instead of sequentially — same query count, no new port
    // surface, and each call still resolves the same soft-deleted/deleted
    // -community rule `findById` already applies.
    const communityIds = [...new Set(sessions.map((s) => s.communityId))];
    const communities = await Promise.all(
      communityIds.map((communityId) =>
        this.communityRepository.findById(communityId),
      ),
    );
    const communityNameById = new Map<string, string>();
    communities.forEach((community, index) => {
      if (community) {
        communityNameById.set(communityIds[index], community.name);
      }
    });

    const performerIds = [...new Set(sessions.map((s) => s.performedById))];
    const emailByPerformerId =
      await this.userDirectory.findEmailsByIds(performerIds);

    return sessions.map((session) => ({
      id: session.id,
      communityId: session.communityId,
      communityName: communityNameById.get(session.communityId) ?? '',
      performedById: session.performedById,
      performedByEmail: emailByPerformerId.get(session.performedById) ?? '',
      performedByName: session.performerName,
      // Completed sessions always carry a non-null completedAt — the
      // ReviewSession domain type keeps it nullable because a draft has
      // none, but every row here came from a `findCompleted…` query.
      startedAt: session.startedAt,
      completedAt: session.completedAt as Date,
    }));
  }
}
